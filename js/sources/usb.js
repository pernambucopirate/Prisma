/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Fonte: armazenamento USB / externo (Tizen Filesystem API). */
(function () {
  'use strict';
  P.sources = P.sources || {};

  var MOCK = !P.isTizen; // no PC: dados de demonstração para testar a interface
  var warmed = {};

  /* ---------- Legendas embutidas em MP4: extração em segundo plano + cópia .srt no pendrive ---------- */
  var SHORT = { por: 'pt', eng: 'en', spa: 'es', jpn: 'ja', fra: 'fr', fre: 'fr', ger: 'de', deu: 'de', ita: 'it', kor: 'ko', chi: 'zh', zho: 'zh', rus: 'ru' };
  function mp4SubNames(entry, tracks) {
    var base = P.stripExt(entry.name), used = {};
    return tracks.map(function (t, i) {
      var k = t.lang ? P.langKey(t.lang) : '';
      var tag = k ? (SHORT[k] || k) : 'faixa' + (i + 1);
      var forced = P.subs.isForced(t.name || '');
      var n = base + '.' + tag + (forced ? '.forced' : '') + '.srt';
      if (used[n.toLowerCase()]) n = base + '.' + tag + '.' + (i + 1) + (forced ? '.forced' : '') + '.srt';
      used[n.toLowerCase()] = 1;
      return n;
    });
  }
  function srtTime(ms) {
    ms = Math.max(0, Math.round(ms));
    var h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, x = ms % 1000;
    var p = function (v, n) { v = String(v); while (v.length < n) v = '0' + v; return v; };
    return p(h, 2) + ':' + p(m, 2) + ':' + p(s, 2) + ',' + p(x, 3);
  }
  function cuesToSrt(cues) {
    return cues.map(function (c, i) {
      var t = String(c.html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<(?!\/?(i|b|u)>)[^>]*>/gi, '')
        .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
      return (i + 1) + '\n' + srtTime(c.start) + ' --> ' + srtTime(c.end) + '\n' + t + '\n';
    }).join('\n');
  }
  var mp4Done = P.store.get('mp4SubsDone4', {});
  var mp4Status = {}, mp4Listeners = [];
  function setMp4Status(path, o) {
    mp4Status[path] = o;
    mp4Listeners = mp4Listeners.filter(function (fn) { try { return fn(path, o) !== false; } catch (e) { return false; } });
  }
  function playingPath() {
    var it = P.player && P.player.isActive && P.player.isActive() && P.player.current();
    return it && it.ref && it.ref.source === 'usb' ? it.ref.path : null;
  }
  var mp4Timer = null;
  function mp4Kick(ms) { clearTimeout(mp4Timer); mp4Timer = setTimeout(mp4Run, ms || 300); }
  function mp4Run() {
    if (mp4Running || !mp4Queue.length) return;
    var playing = playingPath();
    var e = null;
    if (playing) e = mp4Queue.filter(function (q) { return q.path === playing; })[0];
    else if (!(P.player && P.player.isActive && P.player.isActive())) e = mp4Queue[0];
    if (!e) { mp4Kick(10000); return; }
    mp4Running = true;
    var stopIt = function () {
      var pp = playingPath();
      if (pp) return pp !== e.path;
      return !!(P.player && P.player.isActive && P.player.isActive());
    };
    P.sources.usb.cacheMp4Subs(e, stopIt).then(function (n) {
      if (n >= 0) {
        mp4Queue = mp4Queue.filter(function (q) { return q.path !== e.path; });
        if (n > 0 && playingPath() !== e.path) P.toast(T("Legenda do MP4 pronta: {0}", P.prettyName(e.name)), 3500);
      }
    }, function () { mp4Queue = mp4Queue.filter(function (q) { return q.path !== e.path; }); }).then(function () {
      mp4Running = false;
      mp4Kick(300);
    });
  }
  function mp4Key(e) { return e.name + '|' + e.size; }
  var mp4Queue = [], mp4Running = false, mp4Mem = {};
  var dirCache = {};      // listagens desta sessão (abre na hora ao voltar; atualiza em segundo plano)
  // cache de capítulos + faixas + duração (v2), por arquivo
  var infoCache = P.store.get('mkvInfo', {});
  function chapKey(e) { return e.path + '|' + e.size; }
  function validCache(e) {
    var c = infoCache[chapKey(e)];
    return c && c.v === 2 ? c : null;
  }
  var saveInfo = P.debounce(function () {
    var keys = Object.keys(infoCache);
    if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(function (k) { delete infoCache[k]; });
    P.store.set('mkvInfo', infoCache);
  }, 1500);
  function putInfo(e, info) {
    infoCache[chapKey(e)] = {
      v: 2,
      durationMs: info.durationMs || 0,
      chapters: info.chapters || [],
      tracks: info.tracks ? info.tracks.map(function (t) {
        return { type: t.type, codec: t.codec, lang: t.lang, width: t.width, channels: t.channels, dvProfile: t.dvProfile, priv: t.priv ? [t.priv[0], t.priv[1], t.priv[2]] : null };
      }) : null
    };
    saveInfo();
    return infoCache[chapKey(e)];
  }
  function isMkv(name) { return /\.(mkv|webm|mka)$/i.test(name); }
  function isMp4(name) { return P.mp4 && P.mp4.isMp4(name); }
  function isAnalyzable(name) { return isMkv(name) || isMp4(name); }

  /* Normaliza offset para Tizen FileHandle: usa END quando próximo do fim de arquivos > 2 GB */
  /* Posicionamento em arquivos grandes: cada chamada de seek da TV aceita só 32 bits (±2 GB).
   * Para ir além, usa o fim do arquivo ou passos relativos (CURRENT). Confere a posição quando a TV informa. */
  var MAXS = 2147483647;
  var bigMode = P.store.get('bigSeekMode3', '');
  function seekOnce(fh, off, whence, ok, fail) {
    try {
      if (fh.seekNonBlocking) fh.seekNonBlocking(off, function (p) { ok(p); }, function (e) { fail(e || new Error('seek')); }, whence);
      else ok(fh.seek(off, whence));
    } catch (e) { fail(e); }
  }
  function seekAbs(fh, offset, fileSize, cur, ok, fail) {
    var target = offset < 0 ? (fileSize ? fileSize + offset : null) : offset;
    var check = function (p) {
      if (typeof p === 'number' && target !== null && p !== target) return fail(new Error(T("posição errada")));
      ok(target);
    };
    if (offset < 0) return seekOnce(fh, offset, 'END', check, fail);
    if (offset <= MAXS) return seekOnce(fh, offset, 'BEGIN', check, fail);
    if (bigMode === '' || bigMode === 'direct') {
      return seekOnce(fh, offset, 'BEGIN', check, function () { seekAbsAlt(fh, offset, fileSize, check, fail); });
    }
    seekAbsAlt(fh, offset, fileSize, check, fail);
  }
  function seekAbsAlt(fh, offset, fileSize, check, fail) {
    var stepped = function () {
      seekOnce(fh, MAXS, 'BEGIN', function () {
        var rem = offset - MAXS;
        (function step(p) {
          if (rem <= 0) return check(p);
          var st = Math.min(rem, MAXS); rem -= st;
          seekOnce(fh, st, 'CURRENT', step, fail);
        })();
      }, fail);
    };
    if (fileSize && fileSize - offset <= MAXS) return seekOnce(fh, offset - fileSize, 'END', check, stepped);
    stepped();
  }
  /* Leitura pelo motor do navegador (file:// com Range). O leitor de arquivos do Chromium usa
   * posições de 64 bits, ao contrário do FileHandle desta TV, que não passa de 2 GB. */
  function fileUrl(real) {
    var p = String(real || '');
    if (/^file:/i.test(p)) return p;
    return 'file://' + encodeURI(p).replace(/\[/g, '%5B').replace(/\]/g, '%5D').replace(/#/g, '%23').replace(/\?/g, '%3F');
  }
  function xhrRange(real, offset, length, fileSize) {
    return new Promise(function (resolve, reject) {
      if (offset < 0) offset = (fileSize || 0) + offset;
      var x = new XMLHttpRequest(), tooBig = false, done = false;
      try {
        x.open('GET', fileUrl(real), true);
        x.responseType = 'arraybuffer';
        x.setRequestHeader('Range', 'bytes=' + offset + '-' + (offset + length - 1));
      } catch (e) { return reject(e); }
      x.timeout = 20000;
      x.onprogress = function (e) { if (e.loaded > length + 262144) { tooBig = true; x.abort(); } };
      x.onload = function () {
        if (done) return; done = true;
        var b = x.response ? new Uint8Array(x.response) : null;
        if (!b || !b.length) return reject(new Error(T("xhr vazio (status {0})", x.status)));
        if (b.length > length) {
          // servidor de arquivos ignorou o Range: só serve se veio do começo do arquivo
          if (offset === 0) return resolve(b.subarray(0, length));
          return reject(new Error(T("xhr ignorou Range")));
        }
        resolve(b);
      };
      x.onerror = function () { if (!done) { done = true; reject(new Error(T("xhr bloqueado (status {0})", x.status))); } };
      x.onabort = function () { if (!done) { done = true; reject(new Error(tooBig ? T("xhr ignorou Range") : T("xhr cancelado"))); } };
      x.ontimeout = function () { if (!done) { done = true; reject(new Error(T("xhr demorou demais"))); } };
      try { x.send(); } catch (e) { if (!done) { done = true; reject(e); } }
    });
  }

  function readAt(fh, offset, length, fileSize, cur, ok, fail) {
    seekAbs(fh, offset, fileSize, cur, function (pos) {
      var got = function (data) { ok(data instanceof Uint8Array ? data : new Uint8Array(data || []), pos); };
      try {
        if (fh.readDataNonBlocking) fh.readDataNonBlocking(got, function (e) { fail(e || new Error('leitura')); }, length);
        else got(fh.readData(length));
      } catch (e) { fail(e); }
    }, fail);
  }

  function wrapFile(f, vdir) {
    var real = '';
    try { real = f.toURI(); } catch (e) { real = f.fullPath; }
    return {
      name: f.name,
      path: vdir + '/' + f.name,
      isDir: f.isDirectory,
      size: f.isDirectory ? 0 : f.fileSize,
      modified: f.modified ? +f.modified : 0,
      real: String(real).replace(/^file:\/\//, ''),
      _f: f
    };
  }

  var mockTree = {
    'USB_Demo': [
      { name: T("Filmes"), isDir: true }, { name: T("Séries"), isDir: true },
      { name: 'Duna.Parte.Dois.2024.2160p.UHD.BluRay.HDR10+.HEVC.TrueHD.mkv', size: 58e9, mockDur: 9960000 },
      { name: 'Duna.Parte.Dois.2024.2160p.UHD.BluRay.HDR10+.HEVC.TrueHD.pt-BR.srt', size: 9e4 },
      { name: 'Planeta.Azul.4K.AV1.mkv', size: 12e9, mockDur: 3480000 }, { name: 'Show.ao.vivo.mp4', size: 3.2e9, mockDur: 6420000 }
    ],
    'USB_Demo/Séries': [
      { name: 'Ruptura.S02E01.2160p.DV.HDR.mkv', size: 7e9, mockDur: 3420000 }, { name: 'Ruptura.S02E01.2160p.DV.HDR.por.srt', size: 6e4 },
      { name: 'Ruptura.S02E02.2160p.DV.HDR.mkv', size: 7e9, mockDur: 2940000 }, { name: 'Ruptura.S02E03.2160p.DV.HDR.mkv', size: 7e9, mockDur: 3180000 }
    ],
    'USB_Demo/Filmes': [{ name: T("Vazio"), isDir: true }]
  };

  var usb = P.sources.usb = {
    listStorages: function () {
      return new Promise(function (resolve) {
        if (MOCK) return resolve([{ label: 'USB_Demo', name: T("Pendrive (demonstração)") }]);
        try {
          tizen.filesystem.listStorages(function (list) {
            var out = list.filter(function (s) { return (s.type === 'EXTERNAL' || /removable|usb/i.test(s.label)) && s.state !== 'UNMOUNTABLE' && s.state !== 'REMOVED'; })
              .map(function (s, i) { return { label: s.label, name: T("USB {0}{1} · {2}", i, 1, s.label.replace(/^removable_/, '')) }; });
            resolve(out);
          }, function () { resolve([]); });
        } catch (e) { resolve([]); }
      });
    },

    /* espaço total/livre dos dispositivos removíveis (na mesma ordem de listStorages) */
    storageInfo: function () {
      return new Promise(function (resolve) {
        if (MOCK) return resolve([{ capacity: 128e9, available: 41.3e9, type: 'USB_HOST', capacityKnown: true }]);
        try {
          tizen.systeminfo.getPropertyValue('STORAGE', function (st) {
            var units = (st.units || []).filter(function (u) { return u.isRemovable || /USB|MMC/i.test(u.type); });
            resolve(units.map(function (u) {
              var cap = +u.capacity, av = +u.availableCapacity;
              var okAv = isFinite(av) && av >= 0 && av < 2e14;
              var okCap = isFinite(cap) && cap > 0 && cap < 2e14 && (!okAv || av <= cap * 1.01);
              return { capacity: okCap ? cap : 0, available: okAv ? av : 0, type: u.type, capacityKnown: okCap, availableKnown: okAv };
            }));
          }, function () { resolve([]); });
        } catch (e) { resolve([]); }
      });
    },

    /* melhor leitura para o dispositivo i (prefere uma com total válido) */
    pickStorage: function (inf, i, count) {
      var u = inf[i];
      if (u && u.capacityKnown) return u;
      if (count === 1 || !u) { var ok = inf.filter(function (x) { return x.capacityKnown; })[0]; if (ok) return ok; }
      return u || inf[0] || null;
    },

    watchStorages: function (fn) {
      if (MOCK) return;
      try { tizen.filesystem.addStorageStateChangeListener(function () { fn(); }); } catch (e) { }
    },

    cachedDir: function (vdir) { return dirCache[vdir] || null; },

    listDir: function (vdir) {
      return usb._listDir(vdir).then(function (list) { dirCache[vdir] = list; return list; });
    },

    _listDir: function (vdir) {
      return new Promise(function (resolve, reject) {
        if (MOCK) {
          return resolve((mockTree[vdir] || []).map(function (f) {
            return { name: f.name, path: vdir + '/' + f.name, isDir: !!f.isDir, size: f.size || 0, mockDur: f.mockDur || 0, modified: Date.now() - Math.random() * 1e10, real: '/mock/' + vdir + '/' + f.name };
          }));
        }
        try {
          tizen.filesystem.resolve(vdir, function (dir) {
            dir.listFiles(function (files) {
              var showHidden = P.settings.get('showHidden');
              resolve(files.filter(function (f) { return showHidden || f.name.charAt(0) !== '.'; }).map(function (f) { return wrapFile(f, vdir); }));
            }, function (e) { reject(new Error(e.message || T("Não foi possível listar a pasta"))); });
          }, function (e) { reject(new Error(e.message || T("Pasta inacessível"))); }, 'r');
        } catch (e) { reject(e); }
      });
    },

    /* Leitura rápida: FileHandle não bloqueante (Tizen 5.0+) devolve Uint8Array direto e não trava a interface. */
    fastRead: function (real, offset, length, fileSize) {
      return new Promise(function (resolve, reject) {
        if (!real || !(window.tizen && tizen.filesystem && tizen.filesystem.openFile)) return reject(new Error(T("sem FileHandle")));
        var fh;
        try { fh = tizen.filesystem.openFile(real, 'r'); } catch (e) { return reject(e); }
        var closeIt = function () { try { if (fh.closeNonBlocking) fh.closeNonBlocking(function () { }, function () { }); else fh.close(); } catch (e) { } };
        readAt(fh, offset, length, fileSize, null, function (data) { closeIt(); resolve(data); }, function (e) { closeIt(); reject(e || new Error(T("falha de leitura"))); });
      });
    },

    /* Sessão de leitura persistente (1 FileHandle aberto).
     * Em arquivos enormes, a TV pode recusar posicionar além de ~2 GB. A sessão tenta, nesta ordem:
     * a partir do fim, em saltos relativos e, por último, lendo o arquivo em sequência ("walk").
     * O modo que funcionar fica memorizado. sopts: { cancelled(), onWalk(fração) } */
    openSession: function (real, vpath, fileSize, sopts) {
      sopts = sopts || {};
      var fh = null, closed = false, cur = null, chain = Promise.resolve(), forced = null;
      var stats = { mode: '', errors: [] };
      if (!MOCK && real && window.tizen && tizen.filesystem && tizen.filesystem.openFile) {
        try { fh = tizen.filesystem.openFile(real, 'r'); } catch (e) { fh = null; stats.errors.push('abrir: ' + (e.message || e)); }
      }
      var seekP = function (off, whence) {
        return new Promise(function (res, rej) { seekOnce(fh, off, whence, res, rej); });
      };
      var rawRead = function (len) {
        return new Promise(function (res, rej) {
          var got = function (d) { res(d instanceof Uint8Array ? d : new Uint8Array(d || [])); };
          try {
            if (fh.readDataNonBlocking) fh.readDataNonBlocking(got, function (e) { rej(e || new Error('leitura')); }, len);
            else got(fh.readData(len));
          } catch (e) { rej(e); }
        });
      };
      var walk = function (n) {
        var CH = 16 * 1048576;
        return new Promise(function (res, rej) {
          (function step() {
            if (n <= 0) return res();
            if (sopts.cancelled && sopts.cancelled()) return rej(new Error('cancelado'));
            rawRead(Math.min(n, CH)).then(function (d) {
              if (!d.length) return rej(new Error(T("fim inesperado ao ler em sequência")));
              n -= d.length; cur += d.length;
              if (sopts.onWalk && fileSize) sopts.onWalk(cur / fileSize);
              step();
            }, rej);
          })();
        });
      };
      var xhrOk = null; // confere uma vez: os primeiros bytes pelo xhr têm de bater com os do FileHandle
      var xhrRead = function (offset, length) {
        if (!xhrOk) {
          xhrOk = Promise.all([xhrRange(real, 0, 64, fileSize), seekP(0, 'BEGIN').then(function () { return rawRead(64); })]).then(function (r) {
            cur = null;
            var a = r[0], b = r[1];
            if (a.length < 16 || b.length < 16) throw new Error(T("xhr: conferência sem dados"));
            for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) throw new Error('xhr: dados diferentes do arquivo');
            return true;
          });
          xhrOk.catch(function () { });
        }
        return xhrOk.then(function () { return xhrRange(real, offset, length, fileSize); });
      };
      var tryMode = function (mode, offset) {
        if (mode === 'cur') return seekP(offset - cur, 'CURRENT');
        if (mode === 'direct') return seekP(offset, 'BEGIN');
        if (mode === 'end') {
          if (!fileSize || fileSize - offset > MAXS) return Promise.reject(new Error(T("longe do fim")));
          return seekP(offset - fileSize, 'END');
        }
        if (mode === 'step') {
          return seekP(MAXS, 'BEGIN').then(function () {
            var rem = offset - MAXS;
            var stepIt = function () { if (rem <= 0) return; var st = Math.min(rem, MAXS); rem -= st; return seekP(st, 'CURRENT').then(stepIt); };
            return stepIt();
          });
        }
        // walk
        if (cur != null && cur > MAXS && cur <= offset) return walk(offset - cur);
        return seekP(MAXS, 'BEGIN').then(function () { cur = MAXS; return walk(offset - MAXS); });
      };
      var readOnce = function (offset, length) {
        if (offset < 0) offset = fileSize + offset;
        var finish = function (d) {
          if (!d.length && length) throw new Error(T("leitura vazia"));
          cur = offset + d.length; return d;
        };
        if (offset + 0 <= MAXS) {
          var go = (cur != null && cur === offset) ? Promise.resolve() : seekP(offset, 'BEGIN');
          return go.then(function () { return rawRead(length); }).then(finish, function (e) { cur = null; throw e; });
        }
        var modes = [];
        var near = cur != null && Math.abs(offset - cur) <= MAXS;
        if (forced) {
          // modo escolhido por quem lê (depois de conferir que os dados fazem sentido)
          if (forced === 'walk') modes = ['walk'];
          else if (forced === 'xhr') modes = ['xhr'];
          else if (forced === 'direct') modes = near ? ['cur', 'direct'] : ['direct'];
          else if (forced === 'end') modes = (near ? ['cur'] : []).concat(['end', 'step']);
          else modes = (near ? ['cur'] : []).concat(['step']);
        } else {
          if (cur != null && cur <= offset && bigMode === 'walk') modes.push('walk');
          if (near && bigMode !== 'walk') modes.push('cur');
          (bigMode ? [bigMode] : []).concat(['direct', 'xhr', 'end', 'step', 'walk']).forEach(function (m) { if (modes.indexOf(m) < 0) modes.push(m); });
        }
        var i = 0;
        var attempt = function () {
          if (i >= modes.length) return Promise.reject(new Error(stats.errors.slice(-3).join(' | ') || T("não foi possível ler")));
          var m = modes[i++];
          if (m === 'cur' && cur == null) return attempt();
          if (m === 'xhr') {
            return xhrRead(offset, length).then(function (d) { stats.mode = 'xhr'; return d; }, function (e) {
              stats.errors.push('xhr: ' + ((e && e.message) || e));
              return attempt();
            });
          }
          return tryMode(m, offset).then(function () { return rawRead(length); }).then(function (d) {
            d = finish(d);
            stats.mode = m === 'cur' ? (forced || bigMode || 'cur') : m;
            return d;
          }, function (e) {
            if (e && e.message === 'cancelado') throw e;
            stats.errors.push(m + ': ' + ((e && e.message) || e));
            cur = null;
            return attempt();
          });
        };
        return attempt();
      };
      return {
        stats: stats,
        /* força um jeito de posicionar para offsets grandes (null = automático) */
        setMode: function (m) { forced = m || null; cur = null; },
        /* grava o jeito que deu dados válidos, para as próximas leituras do app */
        commitMode: function () {
          var m = forced || (stats.mode !== 'cur' ? stats.mode : '');
          if (m && bigMode !== m) { bigMode = m; P.store.set('bigSeekMode3', m); }
        },
        read: function (offset, length) {
          if (MOCK) return Promise.resolve(new Uint8Array(0));
          if (!fh || closed) return usb.readRange(vpath, offset, length, real, fileSize);
          var p = chain.then(function () { return readOnce(offset, length); });
          chain = p.catch(function () { });
          return p;
        },
        close: function () {
          if (closed) return;
          closed = true;
          chain.then(function () {
            if (fh) {
              try { if (fh.closeNonBlocking) fh.closeNonBlocking(function () { }, function () { }); else fh.close(); } catch (e) { }
              fh = null;
            }
          });
        }
      };
    },

    slowRead: function (vpath, offset, length) {
      return new Promise(function (resolve, reject) {
        tizen.filesystem.resolve(vpath, function (file) {
          file.openStream('r', function (fs) {
            try {
              var size = file.fileSize;
              if (offset < 0) offset = Math.max(0, size + offset);
              fs.position = offset;
              if (typeof fs.position === 'number' && fs.position !== offset) throw new Error(T("posição além do limite"));
              var bytes = fs.readBytes(Math.max(0, Math.min(length === Infinity ? size : length, size - offset)));
              fs.close();
              resolve(new Uint8Array(bytes));
            } catch (e) { try { fs.close(); } catch (e2) { } reject(e); }
          }, function (e) { reject(new Error(e.message)); });
        }, function (e) { reject(new Error(e.message || T("Arquivo inacessível"))); }, 'r');
      });
    },

    /* lê um trecho do arquivo (capítulos MKV, MP4 moov/legendas, hash do OpenSubtitles) */
    readRange: function (vpath, offset, length, real, fileSize) {
      if (MOCK) return Promise.resolve(new Uint8Array(0));
      if (real && bigMode === 'xhr' && (offset < 0 || offset + length > MAXS)) {
        return xhrRange(real, offset, length, fileSize).catch(function () { return usb.fastRead(real, offset, length, fileSize); });
      }
      return usb.fastRead(real, offset, length, fileSize).catch(function () { return usb.slowRead(vpath, offset, length); });
    },

    readBytes: function (vpath, real, size) {
      if (MOCK) {
        var demo = T("1\n00:00:01,000 --> 00:00:05,000\nLegenda de <i>demonstração</i> carregada.\n\n2\n00:00:06,000 --> 00:00:09,500\nAcentuação: ação, coração, pão.\n");
        return Promise.resolve(new TextEncoder().encode(demo));
      }
      return usb.fastRead(real, 0, size || 8 * 1048576, size).catch(function () { return usb.slowRead(vpath, 0, Infinity); });
    },

    /* Pré-aquecimento: ao parar em cima de um vídeo, lê começo e fim do arquivo e já extrai duração/faixas/capítulos */
    warm: function (entry, onInfo) {
      if (MOCK || !entry || entry.isDir || warmed[entry.path]) return;
      warmed[entry.path] = 1;
      var real = entry.real, path = entry.path, size = entry.size;
      usb.fastRead(real, 0, 1048576, size).then(function (head) {
        if (isMkv(entry.name) && !validCache(entry)) {
          P.mkv.readInfo(function (o, l) { return usb.readRange(path, o, l, real, size); }, head.subarray(0, 262144)).then(function (info) {
            putInfo(entry, info);
            if (onInfo) onInfo(entry, usb.compatFor(entry), usb.durationFor(entry));
          });
        } else if (isMp4(entry.name) && !validCache(entry)) {
          P.mp4.readInfo(function (o, l) { return usb.readRange(path, o, l, real, size); }, size, head, false).then(function (info) {
            putInfo(entry, info);
            if (onInfo) onInfo(entry, usb.compatFor(entry), usb.durationFor(entry));
          });
        }
        if (size > 4194304) return usb.fastRead(real, -524288, 524288, size);
      }).catch(function () { delete warmed[path]; });
    },

    infoFor: function (entry) {
      var c = validCache(entry);
      if (c) return Promise.resolve(c);
      if (MOCK) return Promise.resolve({ v: 2, durationMs: entry.mockDur || 0, chapters: [], tracks: null });
      if (isMkv(entry.name)) {
        return P.mkv.readInfo(function (o, l) { return usb.readRange(entry.path, o, l, entry.real, entry.size); }).then(function (info) { return putInfo(entry, info); });
      }
      if (isMp4(entry.name)) {
        return P.mp4.readInfo(function (o, l) { return usb.readRange(entry.path, o, l, entry.real, entry.size); }, entry.size, null, false).then(function (info) { return putInfo(entry, info); });
      }
      return Promise.resolve({ v: 2, durationMs: 0, chapters: [], tracks: null });
    },
    chaptersFor: function (entry) { return usb.infoFor(entry).then(function (i) { return i.chapters || []; }); },
    durationFor: function (entry) {
      if (MOCK && entry && entry.mockDur) return entry.mockDur;
      var c = entry && infoCache[chapKey(entry)];
      return (c && c.durationMs) || 0;
    },

    /* compatibilidade conhecida agora (cache) ou pelo nome */
    compatFor: function (entry) { return P.compat.check(infoCache[chapKey(entry)], entry.name); },

    /* analisa em segundo plano os MKV e MP4 da pasta (só o cabeçalho/moov -> duração + codecs) */
    analyze: function (entries, onEach, isAlive) {
      var list = entries.filter(function (e) { return !e.isDir && isAnalyzable(e.name) && !validCache(e); }).slice(0, 80);
      var i = 0;
      var next = function () {
        if (i >= list.length || (isAlive && !isAlive()) || (P.player && P.player.isActive())) return;
        var e = list[i++];
        usb.infoFor(e).then(function () { onEach(e, usb.compatFor(e), usb.durationFor(e)); }).catch(function () { }).then(function () { setTimeout(next, 40); });
      };
      setTimeout(next, 250);
    },

    /* grava um arquivo de texto (legenda baixada) ao lado do vídeo */
    writeText: function (dirPath, name, text) {
      return new Promise(function (resolve, reject) {
        if (MOCK) return resolve(dirPath + '/' + name);
        tizen.filesystem.resolve(dirPath, function (dir) {
          var f;
          try { f = dir.resolve(name); } catch (e) { try { f = dir.createFile(name); } catch (e2) { return reject(e2); } }
          f.openStream('w', function (fs) {
            try { fs.write(text); fs.close(); resolve(dirPath + '/' + name); } catch (e) { try { fs.close(); } catch (e3) { } reject(e); }
          }, function (e) { reject(new Error(e.message)); }, 'UTF-8');
        }, function (e) { reject(new Error(e.message)); }, 'rw');
      });
    },


    /* lê as legendas embutidas de um MP4 inteiro e grava cópias .srt ao lado do vídeo */
    cacheMp4Subs: function (entry, cancelled) {
      var path = entry.path;
      var dir = path.slice(0, path.lastIndexOf('/'));
      var GB = function (o) { return T("{0} GB", (o / 1073741824).toFixed(1).replace('.', P.dec)); };
      var diag = { reads: 0, fails: 0, firstErr: '', cues: [], writeErr: '' };
      var phase = 0, lastP = 0;
      var prog = function (p) { lastP = Math.max(lastP, Math.min(0.995, p)); setMp4Status(path, { state: 'run', p: lastP, walking: walking }); };
      var walking = false;
      var ss = usb.openSession(entry.real, path, entry.size, {
        cancelled: cancelled,
        onWalk: function (f) { walking = true; prog(phase === 0 ? f * 0.5 : 0.5 + f * 0.5); }
      });
      var count = function (o, pr) {
        diag.reads++;
        return pr.then(function (b) { return b; }, function (e) {
          diag.fails++;
          if (!diag.firstErr) diag.firstErr = T("{0} em {1}", (e && e.message) || 'erro', GB(o < 0 ? entry.size + o : o));
          throw e;
        });
      };
      var reader = function (o, l) { return count(o, ss.read(o, l)); };
      // se o índice não aparecer, o leitor do MP4 tenta outros jeitos de posicionar (dados conferidos pela estrutura do arquivo)
      reader.altModes = ['xhr', 'end', 'step', 'walk'].filter(function (m) { return m !== bigMode; });
      reader.setMode = function (m) { ss.setMode(m); };
      var info = null, names = [], descs = [];
      var publish = function (outs, final) {
        var changed = false;
        outs.forEach(function (cues, i) {
          if (!cues.length) return;
          var d = descs[i];
          if (!d) {
            d = descs[i] = { label: names[i], lang: P.subs.guessLang(names[i]), forced: P.subs.isForced(names[i]), hint: 'srt', live: true, cues: cues };
            d.load = function () { return Promise.resolve(d.cues); };
            changed = true;
          } else d.cues = cues;
          if (final) d.live = false;
        });
        var list = descs.filter(Boolean);
        if (list.length) mp4Mem[path] = list;
        if (P.player) {
          if (changed && P.player.addSubs) P.player.addSubs(path, list);
          if (P.player.refreshSubs) P.player.refreshSubs(path);
        }
      };
      setMp4Status(path, { state: 'run', p: 0 });
      return P.mp4.readSubTracks(reader, entry.size, null, {
        scanFragments: true, cancelled: cancelled,
        onProgress: function (f) { prog(f * 0.5); }
      }).then(function (tracks) {
        info = tracks.info || null;
        if (info && info.moovAt != null) ss.commitMode();
        phase = 1; prog(0.5);
        if (cancelled && cancelled()) return -1;
        if (!tracks.length) return 0;
        names = mp4SubNames(entry, tracks);
        return P.mp4.extractAll({ read: reader }, tracks, {
          cancelled: cancelled,
          onProgress: function (f) { if (!walking) prog(0.5 + f * 0.5); },
          onPartial: function (outs) { publish(outs, false); }
        }).then(function (outs) {
          if (cancelled && cancelled()) return -1;
          outs.forEach(function (c, i) { diag.cues.push((tracks[i].lang || '?') + ':' + tracks[i].samples.length + '→' + c.length); });
          publish(outs, true);
          var got = descs.filter(Boolean);
          if (!got.length) return -2;
          // cópias .srt no pendrive (se não der para gravar, as legendas continuam valendo nesta sessão)
          var w = 0;
          var saveNext = function () {
            if (w >= descs.length) return Promise.resolve();
            var d = descs[w++];
            if (!d) return saveNext();
            return usb.writeText(dir, d.label, cuesToSrt(d.cues)).then(function () { delete dirCache[dir]; })
              .catch(function (e) { if (!diag.writeErr) diag.writeErr = (e && e.message) || 'erro'; }).then(saveNext);
          };
          return saveNext().then(function () {
            if (!diag.writeErr) { mp4Done[mp4Key(entry)] = Date.now(); P.store.set('mp4SubsDone4', mp4Done); }
            return got.length;
          });
        });
      }).then(function (n) {
        ss.close();
        var d = [];
        if (info) {
          d.push(info.moovAt == null ? T("índice (moov) não encontrado") : T("índice em {0}", GB(info.moovAt)));
          if (info.fragmented) d.push('fragmentado');
          if (info.modesTried && info.modesTried.length) d.push(T("jeitos tentados: {0}{1}", info.modesTried.join(', '), info.mode ? T(" (ok: {0})", info.mode) : ''));
          d.push('faixas: ' + (info.handlers.join(', ') || 'nenhuma'));
          if (info.err) d.push('erro: ' + info.err);
        }
        if (diag.cues.length) d.push('falas: ' + diag.cues.join(', '));
        d.push(T("leituras {0}{1}", diag.reads, diag.fails ? T(", falhas {0} (1ª: {1})", diag.fails, diag.firstErr) : ''));
        if (ss.stats.mode) d.push('modo: ' + ss.stats.mode);
        if (ss.stats.errors.length) d.push('tentativas: ' + ss.stats.errors.slice(0, 4).join(' | '));
        if (diag.writeErr) d.push(T("não gravou o .srt: {0}", diag.writeErr));
        var text = d.join(' · ');
        if (n === -2) { setMp4Status(path, { state: 'error', diag: text }); return 0; }
        if (n < 0) setMp4Status(path, { state: 'queue', p: lastP });
        else setMp4Status(path, { state: n ? 'done' : 'none', n: n, diag: text });
        return n;
      }, function (e) {
        ss.close();
        if (e && e.message === 'cancelado') { setMp4Status(path, { state: 'queue', p: lastP }); return -1; }
        setMp4Status(path, { state: 'error', diag: T("falha: {0} · modo: {1} · {2}", (e && e.message) || e, ss.stats.mode || '-', ss.stats.errors.slice(0, 4).join(' | ')) });
        return 0;
      });
    },

    mp4Status: function (path) { return mp4Status[path] || null; },
    _mp4Set: function (p, o) { setMp4Status(p, o); },
    /* fn(path, status); devolva false para parar de ouvir */
    onMp4Status: function (fn) { mp4Listeners.push(fn); },

    /* ao abrir uma pasta: prepara as legendas dos MP4 em segundo plano.
     * Enquanto um vídeo toca, só trabalha no próprio vídeo que está tocando. */
    prefetchMp4Subs: function (entries) {
      if (MOCK || !P.mp4) return;
      var names = {};
      entries.forEach(function (x) { names[x.name.toLowerCase()] = 1; });
      entries.forEach(function (e) {
        if (e.isDir || !isMp4(e.name) || mp4Done[mp4Key(e)]) return;
        if (mp4Queue.some(function (q) { return q.path === e.path; })) return;
        var base = P.stripExt(e.name).toLowerCase() + '.';
        if (Object.keys(names).some(function (n) { return n.indexOf(base) === 0 && /\.srt$/.test(n); })) return; // já tem .srt
        mp4Queue.push(e);
        if (!mp4Status[e.path]) setMp4Status(e.path, { state: 'queue', p: 0 });
      });
      mp4Kick(800);
    },
    /* chamado no play: este arquivo passa na frente da fila */
    prioritizeMp4: function (entry) {
      if (MOCK || !P.mp4 || mp4Done[mp4Key(entry)]) return;
      mp4Queue = mp4Queue.filter(function (q) { return q.path !== entry.path; });
      mp4Queue.unshift(entry);
      if (!mp4Status[entry.path] || mp4Status[entry.path].state !== 'run') setMp4Status(entry.path, { state: 'queue', p: 0 });
      mp4Kick(300);
    },

    /* exclui um arquivo do pendrive (não dá para desfazer) */
    deleteFile: function (entry) {
      var dirPath = entry.path.slice(0, entry.path.lastIndexOf('/'));
      var finish = function () {
        delete dirCache[dirPath]; delete infoCache[chapKey(entry)]; delete warmed[entry.path]; saveInfo();
        if (P.history) P.history.remove('usb:' + entry.path);
      };
      return new Promise(function (resolve, reject) {
        if (MOCK) {
          mockTree[dirPath] = (mockTree[dirPath] || []).filter(function (f) { return f.name !== entry.name; });
          finish(); return resolve();
        }
        var fallback = function () {
          tizen.filesystem.resolve(dirPath, function (dir) {
            var full = entry._f && entry._f.fullPath ? entry._f.fullPath : dir.fullPath + '/' + entry.name;
            dir.deleteFile(full, function () { finish(); resolve(); }, function (e) { reject(new Error(e.message || T("Não foi possível excluir"))); });
          }, function (e) { reject(new Error(e.message || T("Pasta inacessível"))); }, 'rw');
        };
        try {
          if (tizen.filesystem.deleteFile && entry.real) {
            tizen.filesystem.deleteFile(entry.real, function () { finish(); resolve(); }, fallback);
            return;
          }
        } catch (e) { }
        fallback();
      });
    },

    kind: function (name) {
      var e = P.ext(name);
      if (P.VIDEO_EXT.indexOf(e) >= 0 && e !== 'm3u8') return 'video';
      if (P.AUDIO_EXT.indexOf(e) >= 0) return 'audio';
      if (P.subs.isSubFile(name)) return 'sub';
      if (e === 'm3u' || e === 'm3u8') return 'playlist';
      return 'other';
    },

    sortEntries: function (entries, mode) {
      var dirs = entries.filter(function (e) { return e.isDir; }), files = entries.filter(function (e) { return !e.isDir; });
      var cmp = mode === 'date' ? function (a, b) { return b.modified - a.modified; }
        : mode === 'size' ? function (a, b) { return b.size - a.size; }
          : function (a, b) { return P.naturalCompare(a.name, b.name); };
      dirs.sort(function (a, b) { return P.naturalCompare(a.name, b.name); });
      files.sort(cmp);
      return dirs.concat(files);
    },

    /* legendas que combinam com o vídeo (mesmo nome-base) */
    matchSubs: function (video, entries) {
      var base = P.stripExt(video.name).toLowerCase();
      var subs = entries.filter(function (e) { return !e.isDir && usb.kind(e.name) === 'sub'; });
      var videos = entries.filter(function (e) { return !e.isDir && usb.kind(e.name) === 'video'; });
      return subs.filter(function (s) {
        var sb = P.stripExt(s.name).toLowerCase();
        return sb.indexOf(base) === 0 || (videos.length === 1);
      });
    },

    subDescriptor: function (s) {
      return {
        label: s.name,
        lang: P.subs.guessLang(s.name),
        forced: P.subs.isForced(s.name),
        hint: P.ext(s.name),
        load: function (enc) { return usb.readBytes(s.path, s.real, s.size).then(function (b) { return P.decodeBytes(b, enc); }); }
      };
    },

    makeItem: function (entry, entries) {
      var subs = usb.matchSubs(entry, entries).map(usb.subDescriptor);
      var dir = entry.path.slice(0, entry.path.lastIndexOf('/'));
      return {
        id: 'usb:' + entry.path,
        title: P.prettyName(entry.name),
        subtitle: entry.name,
        url: entry.real,
        displayUrl: entry.real,
        ref: { source: 'usb', path: entry.path, dir: dir },
        externalSubs: subs,
        errorHint: T("Dica: a TV não decodifica áudio DTS/TrueHD e alguns codecs antigos. Veja a faixa de áudio (botão verde)."),
        fileName: entry.name,
        fileSize: entry.size,
        reader: function (o, l) { return usb.readRange(entry.path, o, l, entry.real, entry.size); },
        loadChapters: isMkv(entry.name) ? function () { return usb.chaptersFor(entry); } : null,
        saveSub: function (name, text) { return usb.writeText(dir, name, text); },
        decorateMeta: true,
        compat: usb.compatFor(entry),
        checkCompat: function () { return usb.infoFor(entry).then(function () { return usb.compatFor(entry); }); },
        prepare: function () {
          var self = this;
          var jobs = [];
          var subDirs = entries.filter(function (e) { return e.isDir && /^(subs?|legendas?|subtitles?)$/i.test(e.name); });
          if (subDirs.length) {
            jobs.push(Promise.all(subDirs.map(function (d) { return usb.listDir(d.path).catch(function () { return []; }); })).then(function (lists) {
              var base = P.stripExt(entry.name).toLowerCase();
              var singleVideo = entries.filter(function (e) { return usb.kind(e.name) === 'video'; }).length === 1;
              lists.forEach(function (list) {
                list.forEach(function (f) {
                  if (usb.kind(f.name) !== 'sub') return;
                  var fb = P.stripExt(f.name).toLowerCase();
                  if (fb.indexOf(base) === 0 || (list.length < 40 && singleVideo)) {
                    if (!self.externalSubs.some(function (x) { return x.label === f.name; })) self.externalSubs.push(usb.subDescriptor(f));
                  }
                });
              });
            }));
          }
          if (!MOCK && isMp4(entry.name) && mp4Mem[entry.path]) {
            mp4Mem[entry.path].forEach(function (d) { if (!self.externalSubs.some(function (x) { return x.label === d.label; })) self.externalSubs.push(d); });
          } else if (!MOCK && isMp4(entry.name)) {
            jobs.push(P.mp4.readSubTracks(self.reader, entry.size).then(function (tracks) {
              if (!tracks.length) { usb.prioritizeMp4(entry); return; } // índice inacessível daqui: a leitura completa roda em segundo plano
              var names = mp4SubNames(entry, tracks);
              var have = {};
              entries.forEach(function (x) { have[x.name.toLowerCase()] = 1; });
              tracks.forEach(function (t, idx) {
                if (have[names[idx].toLowerCase()]) return; // já existe a cópia .srt (aparece como arquivo de legenda)
                if (t.fragmented) { usb.prioritizeMp4(entry); return; } // MP4 fragmentado: a leitura completa roda em segundo plano
                var langName = t.lang ? P.langName(t.lang) : '';
                var baseLabel = t.name ? (langName && t.name.toLowerCase().indexOf(langName.toLowerCase()) < 0 ? langName + ' · ' + t.name : t.name) : (langName || (T("Faixa {0}{1}", idx, 1)));
                var label = T("{0} (embutida MP4)", baseLabel);
                if (self.externalSubs.some(function (x) { return x.mp4Embedded && x.label === label; })) return;
                self.externalSubs.push({
                  label: label,
                  lang: t.lang || P.subs.guessLang(t.name || ''),
                  forced: P.subs.isForced(t.name || ''),
                  hint: t.codec || 'tx3g',
                  mp4Embedded: true,
                  load: function (enc, opts) {
                    return P.mp4.extractSubCues(function () { return usb.openSession(entry.real, entry.path, entry.size); }, t, opts).then(function (cues) {
                      // leitura completa: guarda a cópia .srt para abrir na hora da próxima vez
                      if (cues.length && !(opts && opts.cancelled && opts.cancelled())) {
                        usb.writeText(dir, names[idx], cuesToSrt(cues)).then(function () { delete dirCache[dir]; }).catch(function () { });
                      }
                      return cues;
                    });
                  }
                });
              });
            }).catch(function () { usb.prioritizeMp4(entry); }));
          }
          if (jobs.length) self.subsReady = Promise.all(jobs);
          return self;
        }
      };
    },

    buildQueue: function (entries, target) {
      var playable = entries.filter(function (e) { var k = usb.kind(e.name); return !e.isDir && (k === 'video' || k === 'audio'); });
      return { queue: playable.map(function (e) { return usb.makeItem(e, entries); }), index: Math.max(0, playable.indexOf(target)) };
    },

    restore: function (ref) {
      var name = String(ref.path || '').split('/').pop();
      var rel = function (p) { var i = String(p || '').indexOf('/'); return i < 0 ? '' : p.slice(i); };
      var relPath = rel(ref.path), relDir = rel(ref.dir);
      var tryDir = function (dir, path) {
        return usb.listDir(dir).then(function (entries) {
          entries = usb.sortEntries(entries, 'name');
          var target = entries.filter(function (e) { return e.path === path; })[0] ||
            entries.filter(function (e) { return !e.isDir && e.name === name; })[0];
          if (!target) throw new Error('nf');
          return usb.buildQueue(entries, target);
        });
      };
      // 1) caminho salvo; 2) mesmo caminho em cada pendrive conectado (sda1/sdb1 podem trocar de nome)
      return tryDir(ref.dir, ref.path).catch(function () {
        return usb.listStorages().then(function (sts) {
          var i = 0;
          var next = function () {
            if (i >= sts.length) throw new Error(T("Arquivo não encontrado. O pendrive com \"{0}\" está conectado?", name));
            var s = sts[i++];
            return tryDir(s.label + relDir, s.label + relPath).catch(next);
          };
          return next();
        });
      });
    }
  };
})();
