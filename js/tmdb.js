/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* TMDB: identifica filmes/séries pelo nome do arquivo e traz pôster, fundo, sinopse e nota (pt-BR). */
(function () {
  'use strict';
  var TL = { 'pt-BR': 'pt-BR', en: 'en-US', es: 'es-ES', 'zh-CN': 'zh-CN', hi: 'hi-IN', fr: 'fr-FR', ar: 'ar-SA', bn: 'bn-BD', ru: 'ru-RU', ur: 'ur-PK' }[P.i18n.code] || 'en-US';
  var CACHE_KEY = TL === 'pt-BR' ? CACHE_KEY : 'tmdbCache.' + TL;
  var API = 'https://api.themoviedb.org/3';
  var IMG = 'https://image.tmdb.org/t/p/';
  var mem = {};          // promessas em andamento/resolvidas
  var cache = P.store.get(CACHE_KEY, {});
  var queue = [], running = 0, MAX = 3;
  var saveSoon = P.debounce(function () {
    var keys = Object.keys(cache);
    if (keys.length > 900) keys.sort(function (a, b) { return cache[a].ts - cache[b].ts; }).slice(0, keys.length - 900).forEach(function (k) { delete cache[k]; });
    P.store.set(CACHE_KEY, cache);
  }, 1500);

  function key() { return P.cred('tmdbKey'); }

  function get(path, params) {
    var k = key(), bearer = k.length > 45;
    var q = Object.keys(params || {}).filter(function (x) { return params[x] !== undefined && params[x] !== ''; })
      .map(function (x) { return x + '=' + encodeURIComponent(params[x]); });
    if (!bearer) q.push('api_key=' + encodeURIComponent(k));
    return P.http('GET', API + path + '?' + q.join('&'), { json: true, timeout: 12000, headers: bearer ? { Authorization: 'Bearer ' + k, Accept: 'application/json' } : {} });
  }

  function schedule(fn) {
    return new Promise(function (resolve, reject) {
      queue.push(function () { return fn().then(resolve, reject); });
      pump();
    });
  }
  function pump() {
    while (running < MAX && queue.length) {
      running++;
      queue.shift()().then(done, done);
    }
    function done() { running--; pump(); }
  }

  var QUALITY = /\b(2160p|1080p|720p|576p|480p|4k|uhd|hdr10\+?|hdr|dv|dovi|imax|web[ -]?dl|webrip|web|bluray|blu ray|bdrip|brrip|remux|hdtv|dvdrip|x26[45]|h ?26[45]|hevc|avc|av1|10bit|8bit|dts|truehd|atmos|aac|ac3|eac3|ddp?\d?|dual|dublado|legendado|nacional|multi|proper|repack|extended|unrated|remastered)\b/i;

  /* "Street.Fighter.2026.IMAX.2160p.WEB-DL.mkv" -> {title:"Street Fighter", year:2026} */
  function parse(name) {
    var n = P.stripExt(P.basename(String(name || ''))).replace(/\[[^\]]*\]/g, ' ').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
    var out = { title: '', year: 0, season: 0, episode: 0 };
    var m = n.match(/\bS(\d{1,2})\s?E(\d{1,3})\b/i) || n.match(/\b(\d{1,2})x(\d{2,3})\b/);
    var cut = n.length;
    if (m) { out.season = +m[1]; out.episode = +m[2]; cut = Math.min(cut, m.index); }
    else {
      var an = n.match(/\s-\s(\d{1,3})(?:v\d)?(?:\s|$)/); // anime: "Nome - 05"
      if (an) { out.season = 1; out.episode = +an[1]; cut = Math.min(cut, an.index); }
    }
    var q = n.search(QUALITY);
    if (q > 0) cut = Math.min(cut, q);
    // ano: a última ocorrência antes das tags de qualidade ("Blade Runner 2049 (2017)" -> 2017)
    var re = /\(?\b(19[3-9]\d|20[0-4]\d)\b\)?/g, y, last = null;
    while ((y = re.exec(n))) { if (y.index > 0 && y.index <= cut) last = y; }
    if (last) { out.year = +last[1]; cut = Math.min(cut, last.index); }
    out.title = n.slice(0, cut).replace(/[\s\-–(]+$/, '').trim() || n;
    return out;
  }

  function normalize(r, type) {
    return {
      type: type, id: r.id, title: r.title || r.name || '', original: r.original_title || r.original_name || '',
      year: +String(r.release_date || r.first_air_date || '').slice(0, 4) || 0,
      overview: r.overview || '', rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : 0,
      poster: r.poster_path || '', backdrop: r.backdrop_path || ''
    };
  }

  function findMovie(p) {
    return get('/search/movie', { query: p.title, year: p.year || '', language: TL, include_adult: 'false' }).then(function (r) {
      if (r.results && r.results.length) return normalize(r.results[0], 'movie');
      if (p.year) return get('/search/movie', { query: p.title, language: TL, include_adult: 'false' }).then(function (r2) { return r2.results && r2.results[0] ? normalize(r2.results[0], 'movie') : null; });
      return null;
    });
  }
  function findTv(p) {
    return get('/search/tv', { query: p.title, first_air_date_year: p.season ? '' : (p.year || ''), language: TL }).then(function (r) {
      return r.results && r.results[0] ? normalize(r.results[0], 'tv') : null;
    });
  }
  function season(id, s) {
    var ck = 'tv' + id + 's' + s;
    if (cache[ck] && Date.now() - cache[ck].ts < 14 * 864e5) return Promise.resolve(cache[ck].m);
    if (mem[ck]) return mem[ck];
    mem[ck] = schedule(function () { return get('/tv/' + id + '/season/' + s, { language: TL }); }).then(function (r) {
      var eps = (r.episodes || []).map(function (e) { return { n: e.episode_number, name: e.name, overview: e.overview, still: e.still_path || '', rating: e.vote_average || 0 }; });
      cache[ck] = { m: eps, ts: Date.now() }; saveSoon();
      return eps;
    }).catch(function () { delete mem[ck]; return []; });
    return mem[ck];
  }

  /* metadados para um nome de arquivo (com cache persistente) */
  function lookup(fileName) {
    if (!key()) return Promise.resolve(null);
    var p = parse(fileName);
    if (!p.title || p.title.length < 2) return Promise.resolve(null);
    var ck = (p.season ? 'tv:' : 'mv:') + p.title.toLowerCase() + ':' + (p.season ? '' : p.year);
    var base;
    if (cache[ck] && Date.now() - cache[ck].ts < (cache[ck].m ? 30 : 5) * 864e5) base = Promise.resolve(cache[ck].m);
    else if (mem[ck]) base = mem[ck];
    else {
      base = mem[ck] = schedule(function () { return p.season ? findTv(p) : findMovie(p).then(function (m) { return m || findTv(p); }); })
        .then(function (m) { cache[ck] = { m: m, ts: Date.now() }; saveSoon(); return m; })
        .catch(function () { delete mem[ck]; return null; });
    }
    return base.then(function (m) {
      if (!m) return null;
      var meta = Object.assign({}, m, { season: p.season, episode: p.episode });
      if (m.type !== 'tv' || !p.season) return meta;
      return season(m.id, p.season).then(function (eps) {
        var e = eps.filter(function (x) { return x.n === p.episode; })[0];
        if (e) { meta.epTitle = e.name; meta.epOverview = e.overview; meta.still = e.still; }
        return meta;
      });
    });
  }

  /* aplica título/pôster/classificação do TMDB a um item do player (com limite de tempo para não atrasar) */
  function decorate(item) {
    if (!key() || !item.fileName) return Promise.resolve(item);
    var t = new Promise(function (res) { setTimeout(function () { res(null); }, 2500); });
    return Promise.race([lookup(item.fileName), t]).then(function (m) {
      if (!m) return item;
      item.meta = m;
      item.title = m.title + (m.year && !m.season ? ' (' + m.year + ')' : '');
      if (m.season) item.subtitle = P.epCode(m.season, m.episode) + (m.epTitle ? ' · ' + m.epTitle : '');
      item.poster = m.still ? IMG + 'w300' + m.still : (m.backdrop ? IMG + 'w300' + m.backdrop : (m.poster ? IMG + 'w342' + m.poster : item.poster));
      var tc = new Promise(function (res) { setTimeout(function () { res(''); }, 2000); });
      return Promise.race([cert(m.type, m.id), tc]).then(function (c) {
        if (c) item.officialRating = c;
        return item;
      });
    }).catch(function () { return item; });
  }

  /* detalhes extras (idioma original, país, duração) a partir do ID do TMDB */
  function details(kind, id) {
    var ck = 'det2:' + kind + ':' + id;
    if (cache[ck] && Date.now() - cache[ck].ts < 30 * 864e5) return Promise.resolve(cache[ck].m);
    if (mem[ck]) return mem[ck];
    mem[ck] = schedule(function () { return get('/' + kind + '/' + id, { language: TL }); }).then(function (r) {
      var rt = r.runtime || (r.episode_run_time && r.episode_run_time[0]) || 0;
      var m = {
        lang: r.original_language || '',
        runtime: rt,
        countries: r.origin_country && r.origin_country.length ? r.origin_country : (r.production_countries || []).map(function (c) { return c.iso_3166_1; })
      };
      cache[ck] = { m: m, ts: Date.now() }; saveSoon();
      return m;
    }).catch(function () { delete mem[ck]; return null; });
    return mem[ck];
  }

  /* classificação indicativa: Brasil primeiro, depois EUA */
  function cert(kind, id) {
    if (!kind || !id) return Promise.resolve('');
    var ck = 'cert:' + kind + ':' + id;
    if (cache[ck] && Date.now() - cache[ck].ts < 60 * 864e5) return Promise.resolve(cache[ck].m);
    if (mem[ck]) return mem[ck];
    var path = kind === 'tv' ? '/tv/' + id + '/content_ratings' : '/movie/' + id + '/release_dates';
    mem[ck] = schedule(function () { return get(path, {}); }).then(function (r) {
      var res = r.results || [];
      var pick = function (cc) {
        var x = res.filter(function (e) { return e.iso_3166_1 === cc; })[0];
        if (!x) return '';
        if (kind === 'tv') return x.rating || '';
        var c = (x.release_dates || []).map(function (d) { return d.certification; }).filter(Boolean);
        return c[0] || '';
      };
      var br = P.i18n.code === 'pt-BR' ? pick('BR') : '', us = pick('US');
      var m = br ? 'BR-' + br : us;
      cache[ck] = { m: m, ts: Date.now() }; saveSoon();
      return m;
    }).catch(function () { delete mem[ck]; return ''; });
    return mem[ck];
  }

  P.tmdb = {
    enabled: function () { return !!key(); },
    cert: cert,
    details: details,
    parse: parse, lookup: lookup, decorate: decorate,
    img: function (path, size) { return path ? IMG + (size || 'w342') + path : ''; },
    clearCache: function () { cache = {}; mem = {}; P.store.set(CACHE_KEY, {}); }
  };
})();
