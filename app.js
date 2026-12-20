(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);

  // ---------- متن‌ها (فارسی و انگلیسی) ----------

  const STR = {
    fa: {
      heroTitle: 'آهنگ‌ها را بشنوید و دانلود کنید',
      heroLead: 'روی هر آهنگ بزنید تا پخش شود و هرکدام را خواستید دانلود کنید.',
      search: 'جستجوی نام آهنگ یا خواننده',
      searchLabel: 'جستجو',
      adminLogin: 'ورود مدیر',
      logout: 'خروج',
      password: 'رمز مدیر',
      loginBtn: 'ورود',
      uploadTitle: 'آپلود آهنگ جدید',
      dropText: 'فایل را اینجا رها کنید یا برای انتخاب بزنید',
      titleLabel: 'نام آهنگ',
      artistLabel: 'خواننده',
      uploadBtn: 'آپلود',
      allSongs: 'همه‌ی آهنگ‌ها',
      count: '{n} آهنگ',
      countOne: '{n} آهنگ',
      download: 'دانلود',
      del: 'حذف',
      sure: 'مطمئنید؟',
      dlCount: '{n} دانلود',
      dlCountOne: '{n} دانلود',
      sizeKB: '{n} کیلوبایت',
      sizeMB: '{n} مگابایت',
      emptyPublic: 'هنوز آهنگی اضافه نشده است.',
      emptyAdmin: 'هنوز آهنگی آپلود نشده. از بخش بالا اولین آهنگ را اضافه کنید.',
      emptyMatch: 'آهنگی با این جستجو پیدا نشد.',
      loadFailed: 'بارگذاری لیست آهنگ‌ها ناموفق بود.',
      uploading: 'در حال آپلود...',
      uploaded: 'آهنگ اضافه شد.',
      pickFile: 'اول یک فایل صوتی انتخاب کنید.',
      aria_play: 'پخش',
      aria_pause: 'توقف',
      aria_prev: 'آهنگ قبلی',
      aria_next: 'آهنگ بعدی',
      aria_seek: 'جلو و عقب بردن',
      aria_lang: 'تغییر زبان',
      err_generic: 'خطایی رخ داد.',
      err_network: 'ارتباط با سرور قطع شد.',
      err_not_admin: 'برای این کار باید به عنوان مدیر وارد شوید.',
      err_forbidden: 'درخواست مجاز نیست.',
      err_bad_request: 'درخواست نامعتبر است.',
      err_login_blocked: 'تعداد تلاش‌های ناموفق زیاد بود. چند دقیقه بعد دوباره امتحان کنید.',
      err_wrong_password: 'رمز عبور اشتباه است.',
      err_no_length: 'اندازه‌ی فایل مشخص نیست.',
      err_too_large: 'حداکثر حجم هر فایل {maxMb} مگابایت است.',
      err_bad_type: 'فرمت فایل پشتیبانی نمی‌شود. فرمت‌های مجاز: {allowed}',
      err_upload_failed: 'ذخیره‌ی فایل ناموفق بود.',
      err_not_found: 'پیدا نشد.',
      err_server_error: 'خطای داخلی سرور.',
      err_method_not_allowed: 'این درخواست پشتیبانی نمی‌شود.',
    },
    en: {
      heroTitle: 'Listen and download your music',
      heroLead: 'Tap any track to play it, and download the ones you like.',
      search: 'Search by song or artist',
      searchLabel: 'Search',
      adminLogin: 'Admin login',
      logout: 'Log out',
      password: 'Admin password',
      loginBtn: 'Log in',
      uploadTitle: 'Upload a new song',
      dropText: 'Drop a file here or tap to choose',
      titleLabel: 'Title',
      artistLabel: 'Artist',
      uploadBtn: 'Upload',
      allSongs: 'All songs',
      count: '{n} songs',
      countOne: '{n} song',
      download: 'Download',
      del: 'Delete',
      sure: 'Sure?',
      dlCount: '{n} downloads',
      dlCountOne: '{n} download',
      sizeKB: '{n} KB',
      sizeMB: '{n} MB',
      emptyPublic: 'No songs yet.',
      emptyAdmin: 'No songs yet. Upload the first one above.',
      emptyMatch: 'No songs match your search.',
      loadFailed: 'Could not load the song list.',
      uploading: 'Uploading...',
      uploaded: 'Song added.',
      pickFile: 'Choose an audio file first.',
      aria_play: 'Play',
      aria_pause: 'Pause',
      aria_prev: 'Previous song',
      aria_next: 'Next song',
      aria_seek: 'Seek',
      aria_lang: 'Change language',
      err_generic: 'Something went wrong.',
      err_network: 'Lost connection to the server.',
      err_not_admin: 'You need to log in as admin first.',
      err_forbidden: 'This request is not allowed.',
      err_bad_request: 'Invalid request.',
      err_login_blocked: 'Too many failed attempts. Try again in a few minutes.',
      err_wrong_password: 'Wrong password.',
      err_no_length: 'The file size is unknown.',
      err_too_large: 'Each file can be at most {maxMb} MB.',
      err_bad_type: 'This file type is not supported. Allowed: {allowed}',
      err_upload_failed: 'Could not save the file.',
      err_not_found: 'Not found.',
      err_server_error: 'Server error.',
      err_method_not_allowed: 'This request is not supported.',
    },
  };

  const state = { songs: [], admin: false, query: '', currentId: null, lang: 'fa' };
  const audio = new Audio();
  audio.preload = 'none';

  let seeking = false;
  let chosenFile = null;

  function t(key, params = {}) {
    let s = STR[state.lang][key];
    if (s === undefined) s = STR.en[key];
    if (s === undefined) return key;
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? params[k] : ''));
  }

  const num = (n, opts) => Number(n).toLocaleString(state.lang === 'fa' ? 'fa-IR' : 'en-US', opts);
  const two = (n) => num(n, { minimumIntegerDigits: 2 });

  // ---------- آیکون‌ها ----------

  const ICONS = {
    play: '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    download: '<svg class="stroke" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg>',
  };

  function icon(name) {
    const tpl = document.createElement('template');
    tpl.innerHTML = ICONS[name]; // رشته‌ی ثابت داخل برنامه، نه ورودی کاربر
    return tpl.content.firstChild;
  }

  // ---------- کمکی‌ها ----------

  function fmtSize(bytes) {
    if (bytes < 1024 * 1024) return t('sizeKB', { n: num(Math.max(1, Math.round(bytes / 1024))) });
    return t('sizeMB', { n: num(Number((bytes / 1048576).toFixed(1))) });
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return two(0) + ':' + two(0);
    return two(Math.floor(sec / 60)) + ':' + two(Math.floor(sec % 60));
  }

  class ApiError extends Error {
    constructor(code, data) {
      super(code || 'generic');
      this.code = code || null;
      this.data = data || {};
    }
  }

  function errText(err) {
    if (!(err instanceof ApiError)) return t('err_network');
    const key = 'err_' + (err.code || 'generic');
    return STR[state.lang][key] ? t(key, err.data) : t('err_generic');
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...opts,
      headers: { 'X-Requested-With': 'musicsite', ...(opts.headers || {}) },
    });
    let data = null;
    try { data = await res.json(); } catch { /* پاسخ بدون JSON */ }
    if (!res.ok) throw new ApiError(data && data.code, data);
    return data;
  }

  function setMsg(el, text, isError) {
    el.textContent = text;
    el.classList.toggle('error', Boolean(isError));
  }

  // ---------- زبان ----------

  function applyLang(lang) {
    state.lang = lang;
    try { localStorage.setItem('lang', lang); } catch { /* حالت خصوصی مرورگر */ }

    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'fa' ? 'rtl' : 'ltr';

    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
    for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));

    const langBtn = $('#langBtn');
    langBtn.textContent = lang === 'fa' ? 'EN' : 'فارسی';
    langBtn.lang = lang === 'fa' ? 'en' : 'fa';

    $('#adminBtn').textContent = state.admin ? t('logout') : t('adminLogin');
    if (!chosenFile) $('#dropText').textContent = t('dropText');
    $('#cur').textContent = fmtTime(audio.currentTime || 0);
    $('#dur').textContent = fmtTime(audio.duration);
    render();
  }

  $('#langBtn').addEventListener('click', () => applyLang(state.lang === 'fa' ? 'en' : 'fa'));

  // ---------- لیست آهنگ‌ها ----------

  function visibleSongs() {
    const q = state.query.trim().toLowerCase();
    if (!q) return state.songs;
    return state.songs.filter((s) => (s.title + ' ' + s.artist).toLowerCase().includes(q));
  }

  function render() {
    const list = $('#list');
    const empty = $('#empty');
    const items = visibleSongs();
    list.textContent = '';

    $('#count').textContent = t(state.songs.length === 1 ? 'countOne' : 'count', { n: num(state.songs.length) });

    for (const s of items) {
      const li = document.createElement('li');
      li.className = 'song';
      li.dataset.id = s.id;

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'play';
      play.append(icon('play'), icon('pause'));
      play.addEventListener('click', () => playSong(s.id));

      const info = document.createElement('div');
      info.className = 'info';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = s.title;
      const meta = document.createElement('div');
      meta.className = 'meta';
      const parts = [];
      if (s.artist) parts.push(s.artist);
      parts.push(fmtSize(s.size));
      parts.push(t(s.downloads === 1 ? 'dlCountOne' : 'dlCount', { n: num(s.downloads) }));
      // هر بخش در یک <bdi> می‌رود تا ترکیب فارسی و انگلیسی ترتیب خط را به‌هم نریزد
      parts.forEach((text, i) => {
        if (i > 0) meta.append(' · ');
        const part = document.createElement('bdi');
        part.textContent = text;
        meta.append(part);
      });
      info.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'actions';
      const dl = document.createElement('a');
      dl.className = 'dl';
      dl.href = '/download/' + s.id;
      dl.setAttribute('aria-label', t('download') + ': ' + s.title);
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = t('download');
      dl.append(icon('download'), label);
      actions.append(dl);

      if (state.admin) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'del';
        del.textContent = t('del');
        del.addEventListener('click', () => onDelete(s, del));
        actions.append(del);
      }

      li.append(play, info, actions);
      list.append(li);
    }

    if (items.length === 0) {
      empty.hidden = false;
      if (state.songs.length === 0) empty.textContent = t(state.admin ? 'emptyAdmin' : 'emptyPublic');
      else empty.textContent = t('emptyMatch');
    } else {
      empty.hidden = true;
    }
    syncPlaying();
  }

  function syncPlaying() {
    const playing = !audio.paused;
    for (const li of document.querySelectorAll('.song')) {
      const active = li.dataset.id === state.currentId;
      const isPlaying = active && playing;
      li.classList.toggle('active', active);
      li.classList.toggle('playing', isPlaying);
      const title = li.querySelector('.name').textContent;
      li.querySelector('.play').setAttribute('aria-label', t(isPlaying ? 'aria_pause' : 'aria_play') + ': ' + title);
    }
    const toggle = $('#toggle');
    toggle.dataset.playing = String(playing);
    toggle.setAttribute('aria-label', t(playing ? 'aria_pause' : 'aria_play'));
  }

  async function loadSongs() {
    const data = await api('/api/songs');
    state.songs = data.songs;
    render();
  }

  // ---------- پخش‌کننده ----------

  function currentSong() {
    return state.songs.find((s) => s.id === state.currentId) || null;
  }

  function playSong(id) {
    if (state.currentId === id) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    const s = state.songs.find((x) => x.id === id);
    if (!s) return;
    state.currentId = id;
    audio.src = '/files/' + id;
    audio.play().catch(() => {});
    $('#player').hidden = false;
    $('#nowTitle').textContent = s.title;
    $('#nowArtist').textContent = s.artist;
    $('#seek').value = 0;
    $('#cur').textContent = fmtTime(0);
    $('#dur').textContent = fmtTime(0);
    render();
  }

  function step(delta) {
    const items = visibleSongs();
    if (items.length === 0) return;
    const i = items.findIndex((s) => s.id === state.currentId);
    const next = items[(i + delta + items.length) % items.length];
    playSong(next.id);
  }

  audio.addEventListener('play', syncPlaying);
  audio.addEventListener('pause', syncPlaying);
  audio.addEventListener('ended', () => step(1));
  audio.addEventListener('loadedmetadata', () => { $('#dur').textContent = fmtTime(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    $('#cur').textContent = fmtTime(audio.currentTime);
    if (!seeking && audio.duration) $('#seek').value = (audio.currentTime / audio.duration) * 1000;
  });

  const seek = $('#seek');
  seek.addEventListener('input', () => {
    seeking = true;
    if (audio.duration) $('#cur').textContent = fmtTime((seek.value / 1000) * audio.duration);
  });
  seek.addEventListener('change', () => {
    if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration;
    seeking = false;
  });

  $('#toggle').addEventListener('click', () => {
    if (!currentSong()) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  $('#prev').addEventListener('click', () => step(-1));
  $('#next').addEventListener('click', () => step(1));

  $('#q').addEventListener('input', (e) => {
    state.query = e.target.value;
    render();
  });

  // ---------- مدیر: ورود و خروج ----------

  function applyAdmin(isAdmin) {
    state.admin = isAdmin;
    $('#adminBtn').textContent = isAdmin ? t('logout') : t('adminLogin');
    $('#uploadPanel').hidden = !isAdmin;
    if (isAdmin) $('#loginForm').hidden = true;
    render();
  }

  $('#adminBtn').addEventListener('click', async () => {
    if (state.admin) {
      try { await api('/api/logout', { method: 'POST' }); } catch { /* نادیده */ }
      applyAdmin(false);
      return;
    }
    const form = $('#loginForm');
    form.hidden = !form.hidden;
    if (!form.hidden) $('#password').focus();
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#loginMsg');
    setMsg(msg, '');
    try {
      await api('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('#password').value }),
      });
      $('#password').value = '';
      applyAdmin(true);
    } catch (err) {
      setMsg(msg, errText(err), true);
    }
  });

  async function onDelete(song, btn) {
    // تأیید دو مرحله‌ای داخل خود صفحه
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = t('sure');
      setTimeout(() => {
        btn.classList.remove('confirm');
        btn.textContent = t('del');
      }, 4000);
      return;
    }
    try {
      await api('/api/songs/' + song.id, { method: 'DELETE' });
      if (state.currentId === song.id) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        state.currentId = null;
        $('#player').hidden = true;
      }
      await loadSongs();
    } catch (err) {
      btn.textContent = errText(err);
    }
  }

  // ---------- مدیر: آپلود ----------

  function chooseFile(file) {
    if (!file) return;
    chosenFile = file;
    $('#dropText').textContent = file.name + ' (' + fmtSize(file.size) + ')';
    if (!$('#title').value) $('#title').value = file.name.replace(/\.[^.]+$/, '').slice(0, 120);
  }

  $('#file').addEventListener('change', (e) => chooseFile(e.target.files[0]));

  const drop = $('#drop');
  for (const ev of ['dragenter', 'dragover']) {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  }
  for (const ev of ['dragleave', 'drop']) {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  }
  drop.addEventListener('drop', (e) => chooseFile(e.dataTransfer.files[0]));

  function sendFile(file, title, artist, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload');
      xhr.setRequestHeader('X-Requested-With', 'musicsite');
      xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-Title', encodeURIComponent(title));
      xhr.setRequestHeader('X-Artist', encodeURIComponent(artist));
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* پاسخ بدون JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new ApiError(data && data.code, data));
      };
      xhr.onerror = () => reject(new Error('network'));
      xhr.send(file);
    });
  }

  $('#uploadForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#uploadMsg');
    if (!chosenFile) return setMsg(msg, t('pickFile'), true);

    const btn = $('#uploadBtn');
    const bar = $('#progress');
    btn.disabled = true;
    bar.hidden = false;
    bar.value = 0;
    setMsg(msg, t('uploading'));
    try {
      await sendFile(chosenFile, $('#title').value.trim(), $('#artist').value.trim(), (p) => { bar.value = p; });
      setMsg(msg, t('uploaded'));
      chosenFile = null;
      $('#file').value = '';
      $('#title').value = '';
      $('#artist').value = '';
      $('#dropText').textContent = t('dropText');
      await loadSongs();
    } catch (err) {
      setMsg(msg, errText(err), true);
    } finally {
      btn.disabled = false;
      bar.hidden = true;
    }
  });

  // ---------- شروع ----------

  (async () => {
    let saved = null;
    try { saved = localStorage.getItem('lang'); } catch { /* حالت خصوصی مرورگر */ }
    const initial = saved === 'fa' || saved === 'en'
      ? saved
      : (navigator.language || '').toLowerCase().startsWith('fa') ? 'fa' : 'en';
    applyLang(initial);

    try {
      const me = await api('/api/me');
      state.admin = me.admin;
    } catch { /* مهمان */ }
    applyAdmin(state.admin);
    try {
      await loadSongs();
    } catch (err) {
      $('#empty').hidden = false;
      $('#empty').textContent = t('loadFailed');
    }
  })();
})();
