/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Fonte: URL direta (HTTP/HTTPS, HLS, DASH), listas M3U e pastas HTTP (índice do nginx/Apache/Caddy/python). */
(function () {
  'use strict';
  P.sources = P.sources || {};

  function abs(base, href) {
    try { return new URL(href, base).href; } catch (e) { return href; }
  }

  function subFromUrl(u, label) {
    return {
      label: label || decodeURIComponent(P.basename(u)),
      lang: P.subs.guessLang(decodeURIComponent(P.basename(u))),
      forced: P.subs.isForced(u),
      hint: P.ext(u),
      load: function (enc) {
        return P.http('GET', u, { responseType: 'arraybuffer', timeout: 20000 }).then(function (buf) { return P.decodeBytes(new Uint8Array(buf), enc); });
      }
    };
  }

  /* GET com Range; desiste se o servidor ignorar o Range (evita baixar o arquivo inteiro) */
  function readRange(u, offset, length) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', u, true);
      x.responseType = 'arraybuffer';
      x.timeout = 20000;
      x.setRequestHeader('Range', offset < 0 ? 'bytes=' + offset : 'bytes=' + offset + '-' + (offset + length - 1));
      x.onreadystatechange = function () {
        if (x.readyState === 2 && x.status !== 206) { x.abort(); reject(new Error(T("Servidor sem suporte a Range"))); }
      };
      x.onload = function () {
        if (x.status !== 206) return;
        var cr = x.getResponseHeader('Content-Range') || '';
        var total = +(cr.split('/')[1] || 0);
        var out = new Uint8Array(x.response); out.total = total;
        resolve(out);
      };
      x.onerror = function () { reject(new Error(T("Falha de conexão"))); };
      x.ontimeout = function () { reject(new Error(T("Tempo esgotado"))); };
      x.send();
    });
  }

  var infoMem = {};
  function isMkvUrl(u) { return /\.(mkv|webm)(\?|$)/i.test(u); }

  var url = P.sources.url = {
    readRange: readRange,
    infoFor: function (u) {
      if (!isMkvUrl(u) || !/^https?:/i.test(u)) return Promise.resolve({ chapters: [], tracks: null });
      if (!infoMem[u]) infoMem[u] = P.mkv.readInfo(function (o, l) { return readRange(u, o, l); }).then(function (i) { infoMem[u] = Promise.resolve(i); i.done = true; return i; });
      return infoMem[u];
    },
    compatFor: function (u) { return P.compat.fromName(decodeURIComponent(P.basename(u))); },
    compatAsync: function (u) { var name = decodeURIComponent(P.basename(u)); return url.infoFor(u).then(function (i) { return P.compat.check(i, name); }); },
    analyze: function (entries, onEach, isAlive) {
      var list = entries.filter(function (e) { return !e.isDir && isMkvUrl(e.url); }).slice(0, 60), i = 0;
      var next = function () {
        if (i >= list.length || (isAlive && !isAlive()) || (P.player && P.player.isActive())) return;
        var e = list[i++];
        url.compatAsync(e.url).then(function (c) { onEach(e, c); }).catch(function () { }).then(function () { setTimeout(next, 60); });
      };
      setTimeout(next, 400);
    },
    recent: function () { return P.store.get('recentUrls', []); },
    remember: function (entry) {
      var list = url.recent().filter(function (r) { return r.url !== entry.url; });
      list.unshift(Object.assign({ ts: Date.now() }, entry));
      P.store.set('recentUrls', list.slice(0, 40));
    },
    forget: function (u) { P.store.set('recentUrls', url.recent().filter(function (r) { return r.url !== u; })); },

    makeItem: function (u, opts) {
      opts = opts || {};
      var name = decodeURIComponent(P.basename(u)) || u;
      var subs = (opts.subs || []).map(function (s) { return typeof s === 'string' ? subFromUrl(s) : s; });
      return {
        id: 'url:' + u,
        title: opts.title || P.prettyName(name),
        subtitle: opts.subtitle || name,
        url: u,
        poster: opts.poster || '',
        ref: { source: 'url', url: u, title: opts.title || '', subs: (opts.subs || []).filter(function (s) { return typeof s === 'string'; }), dir: opts.dir || '', list: opts.list || '' },
        externalSubs: subs,
        errorHint: T("Verifique se o endereço está acessível pela TV (mesma rede) e se o formato é suportado."),
        fileName: name,
        reader: /^https?:/i.test(u) && !/\.(m3u8|mpd)(\?|$)/i.test(u) ? function (o, l) { return readRange(u, o, l); } : null,
        loadChapters: isMkvUrl(u) ? function () { return url.infoFor(u).then(function (i) { return i.chapters || []; }); } : null,
        compat: url.compatFor(u),
        checkCompat: function () { return url.compatAsync(u); },
        decorateMeta: !opts.list && !opts.title
      };
    },

    /* M3U / M3U8 simples (lista de canais/vídeos, não HLS) */
    parseM3U: function (text, base) {
      var lines = text.replace(/\r/g, '').split('\n'), out = [], meta = null;
      if (/#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE)/.test(text)) return null; // é HLS: tocar direto
      lines.forEach(function (l) {
        l = l.trim();
        if (!l) return;
        if (/^#EXTINF/i.test(l)) {
          var title = l.replace(/^#EXTINF:[^,]*,?/i, '').trim();
          var logo = (l.match(/tvg-logo="([^"]*)"/) || [])[1] || '';
          var group = (l.match(/group-title="([^"]*)"/) || [])[1] || '';
          meta = { title: title, logo: logo, group: group };
        } else if (l.charAt(0) !== '#') {
          out.push({ url: abs(base, l), title: (meta && meta.title) || decodeURIComponent(P.basename(l)), logo: meta && meta.logo, group: meta && meta.group });
          meta = null;
        }
      });
      return out;
    },

    loadPlaylist: function (u) {
      return P.http('GET', u, { timeout: 20000 }).then(function (t) {
        var list = url.parseM3U(t, u);
        if (list === null) return null;
        if (!list.length) throw new Error(T("Lista vazia ou inválida"));
        return list;
      });
    },

    /* Índice HTTP de pasta: extrai links de diretórios e arquivos */
    listHttpDir: function (u) {
      if (!/\/$/.test(u)) u += '/';
      return P.http('GET', u, { timeout: 15000 }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var seen = {}, out = [];
        P.$$('a[href]', doc).forEach(function (a) {
          var href = a.getAttribute('href');
          if (!href || /^(\?|#|mailto:|javascript:)/i.test(href) || href === '../' || href === './' || href === '/') return;
          var full = abs(u, href);
          if (full.indexOf(u) !== 0 || full === u) return; // só filhos
          if (seen[full]) return; seen[full] = 1;
          var isDir = /\/$/.test(full);
          var name = decodeURIComponent(full.slice(u.length).replace(/\/$/, ''));
          if (name.indexOf('/') >= 0 || (!P.settings.get('showHidden') && name.charAt(0) === '.')) return;
          // tamanho (índices do nginx/apache trazem texto depois do link)
          var after = a.nextSibling && a.nextSibling.textContent || '';
          var sm = after.match(/(\d+(?:\.\d+)?)\s*([KMGT])?B?\s*$/i) || after.match(/\s(\d{3,})\s*$/);
          var size = 0;
          if (sm) { var mul = { K: 1024, M: 1048576, G: 1073741824, T: 1099511627776 }[String(sm[2] || '').toUpperCase()] || 1; size = parseFloat(sm[1]) * mul; }
          out.push({ name: name, url: full, isDir: isDir, size: size });
        });
        return out;
      });
    },

    kind: function (name) { return P.sources.usb.kind(name); },

    buildDirQueue: function (entries, target, dirUrl) {
      var playable = entries.filter(function (e) { var k = url.kind(e.name); return !e.isDir && (k === 'video' || k === 'audio'); });
      var subs = entries.filter(function (e) { return !e.isDir && url.kind(e.name) === 'sub'; });
      var queue = playable.map(function (e) {
        var base = P.stripExt(e.name).toLowerCase();
        var mine = subs.filter(function (s) { return P.stripExt(s.name).toLowerCase().indexOf(base) === 0 || playable.length === 1; })
          .map(function (s) { return s.url; });
        return url.makeItem(e.url, { subs: mine, dir: dirUrl });
      });
      return { queue: queue, index: Math.max(0, playable.indexOf(target)) };
    },

    restore: function (ref) {
      if (ref.dir) {
        return url.listHttpDir(ref.dir).then(function (entries) {
          entries.sort(function (a, b) { return P.naturalCompare(a.name, b.name); });
          var t = entries.filter(function (e) { return e.url === ref.url; })[0];
          if (!t) return { queue: [url.makeItem(ref.url, { subs: ref.subs })], index: 0 };
          return url.buildDirQueue(entries, t, ref.dir);
        }).catch(function () { return { queue: [url.makeItem(ref.url, { subs: ref.subs })], index: 0 }; });
      }
      return Promise.resolve({ queue: [url.makeItem(ref.url, { title: ref.title, subs: ref.subs })], index: 0 });
    },
    subFromUrl: subFromUrl
  };
})();
