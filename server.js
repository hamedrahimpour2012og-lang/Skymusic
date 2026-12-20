'use strict';
// سرور سایت دانلود آهنگ. فقط از ماژول‌های داخلی Node استفاده می‌کند و نیازی به npm install ندارد.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_MB = Number(process.env.MAX_UPLOAD_MB) || 100;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SONG_DIR = path.join(DATA_DIR, 'songs');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// رمز مدیر: اول ADMIN_PASSWORD، بعد فایل data/admin-password.txt.
// اگر هیچ‌کدام نبود، یک رمز تصادفی ساخته و در همان فایل ذخیره می‌شود تا با ری‌استارت عوض نشود.
// فاصله و خط جدید ابتدا و انتهای رمز حذف می‌شود (مثلاً `set X=abc && node` در ویندوز فاصله‌ی اضافه می‌گذارد).
const PASSWORD_FILE = path.join(DATA_DIR, 'admin-password.txt');
fs.mkdirSync(DATA_DIR, { recursive: true });

let ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
let passwordSource = 'env';
if (!ADMIN_PASSWORD) {
  try {
    ADMIN_PASSWORD = fs.readFileSync(PASSWORD_FILE, 'utf8').trim();
  } catch {
    /* فایل هنوز ساخته نشده */
  }
  passwordSource = 'file';
}
if (!ADMIN_PASSWORD) {
  ADMIN_PASSWORD = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(PASSWORD_FILE, ADMIN_PASSWORD + '\n', { mode: 0o600 });
  passwordSource = 'created';
}

const AUDIO_TYPES = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.weba': 'audio/webm',
};

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

// ---------- پایگاه داده ساده (یک فایل JSON) ----------

fs.mkdirSync(SONG_DIR, { recursive: true });

let songs = [];
if (fs.existsSync(DB_FILE)) {
  try {
    songs = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (!Array.isArray(songs)) throw new Error('db.json باید یک آرایه باشد');
  } catch (err) {
    console.error('فایل db.json خراب است و برای جلوگیری از پاک شدن اطلاعات، سرور اجرا نشد:', err.message);
    process.exit(1);
  }
}

let saving = Promise.resolve();
function saveDb() {
  saving = saving
    .then(async () => {
      const tmp = DB_FILE + '.tmp';
      await fs.promises.writeFile(tmp, JSON.stringify(songs, null, 2));
      await fs.promises.rename(tmp, DB_FILE);
    })
    .catch((err) => console.error('ذخیره db.json ناموفق بود:', err));
  return saving;
}

// ---------- نشست مدیر ----------

const sessions = new Map(); // token -> زمان انقضا
const fails = new Map(); // ip -> { count, until }

setInterval(() => {
  const now = Date.now();
  for (const [t, exp] of sessions) if (exp <= now) sessions.delete(t);
  for (const [ip, f] of fails) if (f.until <= now && f.count === 0) fails.delete(ip);
}, 10 * 60 * 1000).unref();

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const passwordOk = (p) => crypto.timingSafeEqual(sha(String(p).trim()), sha(ADMIN_PASSWORD));

function clientIp(req) {
  if (TRUST_PROXY) {
    const xf = req.headers['x-forwarded-for'];
    if (xf) return String(xf).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function isAdmin(req) {
  const token = parseCookies(req).sid;
  if (!token) return false;
  const exp = sessions.get(token);
  if (!exp) return false;
  if (exp <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function isHttps(req) {
  return process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
}

// ---------- ابزارهای پاسخ ----------

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; media-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  );
}

function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

// پیام‌ها فقط پیش‌فرض‌اند؛ صفحه‌ی سایت از روی code متن را به زبان انتخاب‌شده نشان می‌دهد
const MESSAGES = {
  not_found: 'پیدا نشد.',
  not_admin: 'برای این کار باید به عنوان مدیر وارد شوید.',
  forbidden: 'دسترسی ممنوع است.',
  bad_request: 'درخواست نامعتبر است.',
  login_blocked: 'تعداد تلاش‌های ناموفق زیاد بود. چند دقیقه بعد دوباره امتحان کنید.',
  wrong_password: 'رمز عبور اشتباه است.',
  no_length: 'اندازه‌ی فایل مشخص نیست.',
  too_large: 'حجم فایل بیشتر از حد مجاز است.',
  bad_type: 'فرمت فایل پشتیبانی نمی‌شود.',
  upload_failed: 'ذخیره‌ی فایل ناموفق بود.',
  method_not_allowed: 'این درخواست پشتیبانی نمی‌شود.',
  server_error: 'خطای داخلی سرور.',
};

function fail(res, status, code, extra = {}) {
  sendJson(res, status, { code, message: MESSAGES[code] || MESSAGES.server_error, ...extra });
}

function readJson(req, limit = 2048) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('bad_json'));
      }
    });
    req.on('error', reject);
  });
}

function requireAdmin(req, res) {
  if (!isAdmin(req)) {
    fail(res, 401, 'not_admin');
    return false;
  }
  // علاوه بر SameSite=Strict، هدر سفارشی هم لازم است تا درخواست از صفحه‌ی خود سایت باشد
  if (req.headers['x-requested-with'] !== 'musicsite') {
    fail(res, 403, 'forbidden');
    return false;
  }
  return true;
}

const publicSong = (s) => ({
  id: s.id,
  title: s.title,
  artist: s.artist,
  size: s.size,
  createdAt: s.createdAt,
  downloads: s.downloads || 0,
});

function cleanText(value, max) {
  let s = '';
  try {
    s = decodeURIComponent(String(value || ''));
  } catch {
    s = String(value || '');
  }
  // حذف کاراکترهای کنترلی و فاصله‌های اضافه
  s = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max);
}

function safeFileName(name) {
  return name.replace(/[\\/:*?"<>|%\u0000-\u001f]/g, '').trim().slice(0, 150) || 'song';
}

// ---------- ارسال فایل با پشتیبانی از Range (برای پخش و جلو/عقب بردن) ----------

function sendFile(req, res, filePath, contentType, extraHeaders = {}) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return fail(res, 404, 'not_found');
    const size = st.size;
    let start = 0;
    let end = size - 1;
    let status = 200;

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (m[1] === '' && m[2] === '')) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      if (m[1] === '') {
        start = Math.max(0, size - Number(m[2]));
      } else {
        start = Number(m[1]);
        if (m[2] !== '') end = Math.min(Number(m[2]), size - 1);
      }
      if (start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      status = 206;
    }

    const headers = {
      'Content-Type': contentType,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
      ...extraHeaders,
    };
    if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') return res.end();

    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

// ---------- مسیرها ----------

async function handleLogin(req, res) {
  const ip = clientIp(req);
  const f = fails.get(ip);
  if (f && f.until > Date.now()) {
    return fail(res, 429, 'login_blocked');
  }
  let body;
  try {
    body = await readJson(req);
  } catch {
    return fail(res, 400, 'bad_request');
  }
  if (typeof body.password !== 'string' || !passwordOk(body.password)) {
    const cur = fails.get(ip) || { count: 0, until: 0 };
    cur.count += 1;
    if (cur.count >= 5) {
      cur.until = Date.now() + 15 * 60 * 1000;
      cur.count = 0;
    }
    fails.set(ip, cur);
    return fail(res, 401, 'wrong_password');
  }
  fails.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, Date.now() + SESSION_MS);
  const cookie =
    `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}` +
    (isHttps(req) ? '; Secure' : '');
  sendJson(res, 200, { admin: true }, { 'Set-Cookie': cookie });
}

function handleLogout(req, res) {
  const token = parseCookies(req).sid;
  if (token) sessions.delete(token);
  sendJson(res, 200, { admin: false }, {
    'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
  });
}

async function handleUpload(req, res) {
  if (!requireAdmin(req, res)) return;

  const length = Number(req.headers['content-length']);
  if (!Number.isFinite(length) || length <= 0) return fail(res, 411, 'no_length');
  if (length > MAX_BYTES) return fail(res, 413, 'too_large', { maxMb: MAX_MB });

  const originalName = cleanText(req.headers['x-filename'], 200);
  const ext = path.extname(originalName).toLowerCase();
  if (!AUDIO_TYPES[ext]) {
    return fail(res, 415, 'bad_type', { allowed: Object.keys(AUDIO_TYPES).join(', ') });
  }

  const baseName = path.basename(originalName, path.extname(originalName));
  const title = cleanText(req.headers['x-title'], 120) || baseName || 'بدون عنوان';
  const artist = cleanText(req.headers['x-artist'], 120);

  const id = crypto.randomBytes(8).toString('hex');
  const finalPath = path.join(SONG_DIR, id + ext);
  const tmpPath = finalPath + '.part';

  let received = 0;
  const counter = new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      if (received > MAX_BYTES) return cb(new Error('too_large'));
      cb(null, chunk);
    },
  });

  try {
    await pipeline(req, counter, fs.createWriteStream(tmpPath, { flags: 'wx' }));
    await fs.promises.rename(tmpPath, finalPath);
  } catch (err) {
    fs.unlink(tmpPath, () => {});
    if (err.message === 'too_large') {
      res.setHeader('Connection', 'close');
      return fail(res, 413, 'too_large', { maxMb: MAX_MB });
    }
    console.error('آپلود ناموفق:', err.message);
    if (!res.headersSent) return fail(res, 500, 'upload_failed');
    return;
  }

  const song = {
    id,
    title,
    artist,
    ext,
    size: received,
    createdAt: new Date().toISOString(),
    downloads: 0,
  };
  songs.push(song);
  await saveDb();
  sendJson(res, 201, { song: publicSong(song) });
}

async function handleDelete(req, res, id) {
  if (!requireAdmin(req, res)) return;
  const i = songs.findIndex((s) => s.id === id);
  if (i === -1) return fail(res, 404, 'not_found');
  const [song] = songs.splice(i, 1);
  await saveDb();
  fs.unlink(path.join(SONG_DIR, song.id + song.ext), () => {});
  sendJson(res, 200, { ok: true });
}

function handleStream(req, res, id) {
  const song = songs.find((s) => s.id === id);
  if (!song) return fail(res, 404, 'not_found');
  sendFile(req, res, path.join(SONG_DIR, song.id + song.ext), AUDIO_TYPES[song.ext]);
}

function handleDownload(req, res, id) {
  const song = songs.find((s) => s.id === id);
  if (!song) return fail(res, 404, 'not_found');
  const pretty = safeFileName(song.artist ? `${song.artist} - ${song.title}` : song.title) + song.ext;
  const encoded = encodeURIComponent(pretty).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  if (req.method === 'GET' && !req.headers.range) {
    song.downloads = (song.downloads || 0) + 1;
    saveDb();
  }
  sendFile(req, res, path.join(SONG_DIR, song.id + song.ext), 'application/octet-stream', {
    'Content-Disposition': `attachment; filename="song${song.ext}"; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'no-store',
  });
}

function handleStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    return fail(res, 400, 'bad_request');
  }
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) return fail(res, 403, 'forbidden');
  const type = STATIC_TYPES[path.extname(full).toLowerCase()];
  if (!type) return fail(res, 404, 'not_found');
  sendFile(req, res, full, type, { 'Cache-Control': 'no-cache' });
}

async function route(req, res) {
  setSecurityHeaders(res);
  const { pathname } = new URL(req.url, 'http://localhost');
  const method = req.method;
  const read = method === 'GET' || method === 'HEAD';

  if (pathname === '/api/songs' && read) {
    const list = songs.map(publicSong).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return sendJson(res, 200, { songs: list });
  }
  if (pathname === '/api/me' && read) return sendJson(res, 200, { admin: isAdmin(req) });
  if (pathname === '/api/login' && method === 'POST') return handleLogin(req, res);
  if (pathname === '/api/logout' && method === 'POST') return handleLogout(req, res);
  if (pathname === '/api/upload' && method === 'POST') return handleUpload(req, res);

  let m;
  if ((m = /^\/api\/songs\/([a-f0-9]{16})$/.exec(pathname)) && method === 'DELETE') {
    return handleDelete(req, res, m[1]);
  }
  if ((m = /^\/files\/([a-f0-9]{16})$/.exec(pathname)) && read) return handleStream(req, res, m[1]);
  if ((m = /^\/download\/([a-f0-9]{16})$/.exec(pathname)) && read) return handleDownload(req, res, m[1]);

  if (read) return handleStatic(req, res, pathname);
  fail(res, 405, 'method_not_allowed');
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) fail(res, 500, 'server_error');
    else res.destroy();
  });
});
server.requestTimeout = 30 * 60 * 1000; // آپلود فایل‌های بزرگ روی اینترنت کند

server.listen(PORT, HOST, () => {
  console.log(`سایت اجرا شد: http://localhost:${PORT}`);
  console.log(`پوشه‌ی داده‌ها: ${DATA_DIR}`);
  console.log('');
  if (passwordSource === 'created') {
    console.log('رمز مدیر ساخته شد و در فایل زیر ذخیره شد (با ری‌استارت عوض نمی‌شود):');
    console.log(`  رمز:  ${ADMIN_PASSWORD}`);
    console.log(`  فایل: ${PASSWORD_FILE}`);
    console.log('برای رمز دلخواه، محتوای همین فایل را عوض کنید و سرور را دوباره اجرا کنید.');
  } else if (passwordSource === 'file') {
    console.log(`رمز مدیر از فایل ${PASSWORD_FILE} خوانده شد.`);
  } else {
    console.log('رمز مدیر از متغیر ADMIN_PASSWORD خوانده شد.');
  }
});
