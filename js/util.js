/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Prisma Player — utilitários gerais.
 * Alvo: Tizen 5.5 (Chromium ~69). Nada de ?. / ?? / flex gap. */
(function () {
  'use strict';
  var P = window.P = {};

  P.isTizen = typeof window.tizen !== 'undefined';
  /* separador decimal e relógio de 12/24 h conforme o idioma da interface */
  var UI = (window.PRISMA_I18N && window.PRISMA_I18N.code) || 'en';
  P.dec = /^(pt|es|fr|ru)/.test(UI) ? ',' : '.';
  P.clock12 = /^(en|hi|bn|ur|ar)/.test(UI);
  P.rtl = !!(window.PRISMA_I18N && window.PRISMA_I18N.rtl);
  P.hasAVPlay = !!(window.webapis && window.webapis.avplay);

  P.$ = function (sel, root) { return (root || document).querySelector(sel); };
  P.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* Cria elemento: P.el('div.classe#id', {attrs}, [filhos|texto]) */
  P.el = function (spec, attrs, children) {
    var m = spec.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
    var tag = (m && m[1]) || 'div';
    var node = document.createElement(tag);
    if (m && m[2]) {
      m[2].replace(/([.#])([\w-]+)/g, function (_, t, v) {
        if (t === '.') node.classList.add(v); else node.id = v;
      });
    }
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { node.style.setProperty(s, v[s]); });
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (k === 'data' && typeof v === 'object') Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children !== undefined && children !== null) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return node;
  };

  P.escapeHtml = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  P.fmtTime = function (ms) {
    if (!isFinite(ms) || ms < 0) ms = 0;
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
  };

  P.fmtDuration = function (ms) {
    if (!isFinite(ms) || ms <= 0) return '';
    if (ms < 60000) return ms >= 1000 ? Math.round(ms / 1000) + 's' : '';
    var m = Math.round(ms / 60000), h = Math.floor(m / 60);
    return h ? h + 'h' + (m % 60 ? ' ' + (m % 60) + 'min' : '') : m + 'min';
  };

  P.fmtClock = function (d) {
    d = d || new Date();
    var m = String(d.getMinutes()).padStart(2, '0');
    if (P.clock12) { var h = d.getHours() % 12 || 12, am = d.getHours() < 12; return h + ':' + m + (UI === 'ar' ? (am ? ' ص' : ' م') : (am ? ' AM' : ' PM')); }
    return String(d.getHours()).padStart(2, '0') + ':' + m;
  };

  P.fmtSize = function (bytes) {
    if (!bytes && bytes !== 0) return '';
    var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
    while (bytes >= 1024 && i < u.length - 1) { bytes /= 1024; i++; }
    return (P.rtl ? '\u200e' : '') + bytes.toFixed(i >= 3 ? 2 : (i ? 1 : 0)).replace('.', P.dec) + ' ' + u[i];
  };

  P.basename = function (p) { return String(p).replace(/[?#].*$/, '').split('/').pop(); };
  P.stripExt = function (n) { return String(n).replace(/\.[^.\/]+$/, ''); };
  P.ext = function (n) { var m = String(n).replace(/[?#].*$/, '').match(/\.([^.\/]+)$/); return m ? m[1].toLowerCase() : ''; };

  P.VIDEO_EXT = ['mkv', 'mp4', 'm4v', 'mov', 'avi', 'ts', 'm2ts', 'mts', 'webm', 'wmv', 'asf', 'flv', 'mpg', 'mpeg', 'vob', '3gp', 'rmvb', 'divx', 'm3u8', 'mpd'];
  P.AUDIO_EXT = ['mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'ac3', 'eac3'];
  P.SUB_EXT = ['srt', 'vtt', 'ass', 'ssa', 'smi', 'sami', 'sub', 'txt'];
  P.PLAYLIST_EXT = ['m3u', 'm3u8'];

  /* Nome amigável a partir de um arquivo: "The.Movie.2019.2160p.HDR.mkv" -> "The Movie 2019" */
  P.prettyName = function (name) {
    var n = P.stripExt(name).replace(/[._]+/g, ' ');
    var cut = n.search(/\b(2160p|1080p|720p|480p|4k|uhd|hdr10\+?|hdr|dv|web[- ]?dl|webrip|bluray|blu ray|remux|x26[45]|h ?26[45]|hevc|av1|dts|truehd|atmos|aac|ac3|ddp?5)\b/i);
    if (cut > 3) n = n.slice(0, cut);
    var ep = name.match(/[Ss](\d{1,2})[Ee](\d{1,3})/);
    n = n.trim();
    return ep && n.indexOf(ep[0]) < 0 ? n + ' · ' + P.epCode(+ep[1], +ep[2]) : n;
  };

  /* Ordenação natural: "Ep 2" antes de "Ep 10" */
  P.naturalCompare = function (a, b) {
    return String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
  };

  /* Armazenamento local seguro */
  P.store = {
    get: function (k, def) {
      try { var v = localStorage.getItem('prisma.' + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set: function (k, v) {
      try { localStorage.setItem('prisma.' + k, JSON.stringify(v)); } catch (e) { /* cheio ou indisponível */ }
    },
    del: function (k) { try { localStorage.removeItem('prisma.' + k); } catch (e) { } }
  };

  /* Decodifica bytes de legenda detectando a codificação. Legendas BR antigas costumam ser Windows-1252. */
  P.decodeBytes = function (bytes, enc) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!enc || enc === 'auto') {
      if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
      if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
      if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
      try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
      catch (e) { return new TextDecoder('windows-1252').decode(u8); }
    }
    try { return new TextDecoder(enc).decode(u8); } catch (e2) { return new TextDecoder('utf-8').decode(u8); }
  };

  /* Busca de rede com timeout */
  P.http = function (method, url, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url, true);
      x.timeout = opts.timeout || 15000;
      if (opts.responseType) x.responseType = opts.responseType;
      var h = opts.headers || {};
      Object.keys(h).forEach(function (k) { x.setRequestHeader(k, h[k]); });
      x.onload = function () {
        if (x.status >= 200 && x.status < 300 || (x.status === 0 && x.response)) {
          if (opts.responseType) return resolve(x.response);
          var t = x.responseText;
          if (opts.json) { try { resolve(t ? JSON.parse(t) : null); } catch (e) { reject(new Error(T("Resposta inválida do servidor"))); } }
          else resolve(t);
        } else {
          var err = new Error(T("HTTP {0}", x.status)); err.status = x.status; reject(err);
        }
      };
      x.onerror = function () { reject(new Error(T("Falha de conexão"))); };
      x.ontimeout = function () { reject(new Error(T("Tempo esgotado"))); };
      x.send(opts.body !== undefined ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : null);
    });
  };

  /* Toast */
  var toastTimer = null;
  P.toast = function (msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 3200);
  };

  P.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  };

  /* Datas no idioma da interface. Usa o Intl da TV quando ele conhece o idioma; senão monta com os nomes traduzidos. */
  var MONTHS = null, DAYS = null;
  P.fmtDate = function (d, style) {
    d = d instanceof Date ? d : new Date(d);
    if (isNaN(d.getTime())) return '';
    var loc = (P.i18n && P.i18n.locale) || 'en-US';
    var opts = style === 'weekday' ? { weekday: 'long', day: 'numeric', month: 'long' } : style === 'short' ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' };
    try {
      if (window.Intl && Intl.DateTimeFormat && Intl.DateTimeFormat.supportedLocalesOf([loc]).length) return d.toLocaleDateString(loc, opts);
    } catch (e) { }
    if (!MONTHS) {
      MONTHS = [T("janeiro"), T("fevereiro"), T("março"), T("abril"), T("maio"), T("junho"), T("julho"), T("agosto"), T("setembro"), T("outubro"), T("novembro"), T("dezembro")];
      DAYS = [T("domingo"), T("segunda-feira"), T("terça-feira"), T("quarta-feira"), T("quinta-feira"), T("sexta-feira"), T("sábado")];
    }
    var date = T("{0} de {1} de {2}", d.getDate(), MONTHS[d.getMonth()], d.getFullYear());
    if (style === 'weekday') return T("{0}, {1} de {2}", DAYS[d.getDay()], d.getDate(), MONTHS[d.getMonth()]);
    return date;
  };

  /* código de temporada/episódio no idioma da interface: T1E2 (pt/es), S1E2 (en e outros) */
  P.epCode = function (s, e, colon) { return colon ? T("T{0}:E{1}", s, e) : T("T{0}E{1}", s, e); };

  P.uuid = function () {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  };

  /* nome do idioma na língua da interface (códigos ISO 639-1, 639-2/B e 639-2/T) */
  var LANG_NAMES = null;
  P.langName = function (code) {
    if (!LANG_NAMES) {
      LANG_NAMES = {
        por: T("Português"), 'pt-br': T("Português (BR)"), pob: T("Português (BR)"), 'pt-pt': T("Português (PT)"),
        eng: T("Inglês"), spa: T("Espanhol"), jpn: T("Japonês"), fre: T("Francês"), ger: T("Alemão"), ita: T("Italiano"), kor: T("Coreano"),
        chi: T("Chinês"), rus: T("Russo"), hin: T("Hindi"), ara: T("Árabe"), ben: T("Bengali"), urd: T("Urdu"), tur: T("Turco"), pol: T("Polonês"),
        dut: T("Holandês"), swe: T("Sueco"), dan: T("Dinamarquês"), nor: T("Norueguês"), fin: T("Finlandês"), cze: T("Tcheco"), hun: T("Húngaro"),
        gre: T("Grego"), heb: T("Hebraico"), tha: T("Tailandês"), vie: T("Vietnamita"), ind: T("Indonésio"), may: T("Malaio"), ukr: T("Ucraniano"),
        rum: T("Romeno"), per: T("Persa"), tam: T("Tâmil"), tel: T("Telugo"), tgl: T("Tagalo"), ice: T("Islandês"), cat: T("Catalão"), baq: T("Basco"),
        glg: T("Galego"), und: T("Indefinido"), '': T("Indefinido")
      };
    }
    var raw = String(code || '').toLowerCase();
    if (LANG_NAMES[raw]) return LANG_NAMES[raw];
    var k = P.langKey(raw);
    return LANG_NAMES[k] || (code ? String(code).toUpperCase() : LANG_NAMES.und);
  };

  var LANG_ALIASES = {
    por: 'pt pob ptbr brazilian portuguese', eng: 'en english', spa: 'es esp spanish', jpn: 'ja japanese', fre: 'fr fra french',
    ger: 'de deu german', ita: 'it italian', kor: 'ko korean', chi: 'zh zho cmn yue chinese mandarin', rus: 'ru russian', hin: 'hi hindi',
    ara: 'ar arabic', ben: 'bn bengali bangla', urd: 'ur urdu', tur: 'tr turkish', pol: 'pl polish', dut: 'nl nld dutch', swe: 'sv swedish',
    dan: 'da danish', nor: 'no nb nn nob norwegian', fin: 'fi finnish', cze: 'cs ces czech', hun: 'hu hungarian', gre: 'el ell greek',
    heb: 'he iw hebrew', tha: 'th thai', vie: 'vi vietnamese', ind: 'id indonesian', may: 'ms msa malay', ukr: 'uk ukrainian', rum: 'ro ron romanian',
    per: 'fa fas persian farsi', tam: 'ta tamil', tel: 'te telugu', tgl: 'tl fil tagalog filipino', ice: 'is isl icelandic', cat: 'ca catalan',
    baq: 'eu eus basque', glg: 'gl galician'
  };
  var LANG_INDEX = {};
  Object.keys(LANG_ALIASES).forEach(function (k) { LANG_INDEX[k] = k; LANG_ALIASES[k].split(' ').forEach(function (a) { LANG_INDEX[a] = k; }); });
  /* Normaliza idioma para comparação ("pt-BR", "por", "pob" -> "por"; "zh-CN", "chi" -> "chi") */
  P.langKey = function (code) {
    var k = String(code || '').toLowerCase().replace('_', '-');
    if (!k) return '';
    if (LANG_INDEX[k]) return LANG_INDEX[k];
    var base = k.split(/[-\s(]/)[0];
    if (LANG_INDEX[base]) return LANG_INDEX[base];
    return k.slice(0, 3);
  };


  /* Ícones SVG (traço) */
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    usb: '<rect x="7" y="2" width="10" height="7" rx="1"/><path d="M5 9h14v8a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5z"/><path d="M10 5h.01M14 5h.01"/>',
    link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
    server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
    pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z" fill="currentColor"/>',
    prev: '<path d="M19 20L9 12l10-8z" fill="currentColor"/><path d="M5 5v14"/>',
    next: '<path d="M5 4l10 8-10 8z" fill="currentColor"/><path d="M19 5v14"/>',
    back10: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
    fwd10: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
    cc: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>',
    audio: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    screen: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    resume: '<circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z" fill="currentColor"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    tv: '<rect x="2" y="7" width="20" height="13" rx="2"/><path d="M17 2l-5 5-5-5"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
    speed: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/>',
    bluetooth: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
    mute: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M23 9l-6 6M17 9l6 6"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M16 7l3 3M14 9l2 2"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    heartf: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" fill="currentColor"/>',
    restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill="currentColor" stroke="none"/>'
  };
  P.icon = function (name, cls) {
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  };
  P.iconEl = function (name, cls) { var s = document.createElement('span'); s.className = 'icw'; s.innerHTML = P.icon(name, cls); return s; };
})();
