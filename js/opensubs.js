/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* OpenSubtitles.com (API REST v1): busca por hash, TMDB/IMDb ID e título original (com fallback em cascata). */
(function () {
  'use strict';
  var API = 'https://api.opensubtitles.com/api/v1';
  var UA = 'PrismaPlayer v' + P.version;
  var LANGS = { por: 'pt-br,pt-pt', eng: 'en', spa: 'es', jpn: 'ja', fre: 'fr', ger: 'de', ita: 'it', kor: 'ko', chi: 'zh-cn,zh-tw', hin: 'hi', ara: 'ar', ben: 'bn', rus: 'ru', urd: 'ur', tur: 'tr', pol: 'pl', dut: 'nl' };

  function key() { return P.cred('osApiKey'); }

  function headers(extra) {
    var h = { 'Api-Key': key(), 'X-User-Agent': UA, 'Content-Type': 'application/json', 'Accept': 'application/json' };
    var tok = P.store.get('osToken', null);
    if (tok && tok.exp > Date.now()) h.Authorization = 'Bearer ' + tok.token;
    return Object.assign(h, extra || {});
  }
  function base() {
    var tok = P.store.get('osToken', null);
    return tok && tok.exp > Date.now() && tok.base ? 'https://' + tok.base + '/api/v1' : API;
  }

  function login() {
    var user = P.cred('osUser'), pass = P.cred('osPass');
    var tok = P.store.get('osToken', null);
    if (!user || !pass) return Promise.resolve(null);
    if (tok && tok.exp > Date.now() && tok.user === user) return Promise.resolve(tok);
    return P.http('POST', API + '/login', { json: true, body: { username: user, password: pass }, headers: headers() }).then(function (r) {
      var t = { token: r.token, base: r.base_url || '', user: user, exp: Date.now() + 20 * 3600 * 1000 };
      P.store.set('osToken', t);
      return t;
    }).catch(function () { return null; });
  }

  /* hash do OpenSubtitles: tamanho + soma (64 bits) dos primeiros e últimos 64 KB.
   * Usa offset negativo (-65536) para a cauda para evitar erro de 32 bits em arquivos > 2 GB/4 GB. */
  function osHash(reader, size) {
    var CH = 65536;
    return reader(0, CH).then(function (head) {
      size = size || (head && head.total) || 0;
      if (!head || head.length < CH || !size || size < CH * 2) throw new Error(T("tamanho desconhecido"));
      return reader(-CH, CH).catch(function () { return reader(size - CH, CH); }).then(function (tail) {
        if (!tail || tail.length < CH) throw new Error(T("leitura incompleta"));
        var lo = size >>> 0, hi = Math.floor(size / 4294967296) >>> 0;
        var add = function (b) {
          for (var i = 0; i + 8 <= CH; i += 8) {
            var l = (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
            var h = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
            var s = lo + l;
            lo = s >>> 0;
            hi = (hi + h + (s > 4294967295 ? 1 : 0)) >>> 0;
          }
        };
        add(head); add(tail);
        return ('00000000' + hi.toString(16)).slice(-8) + ('00000000' + lo.toString(16)).slice(-8);
      });
    });
  }

  /* A API v1 exige parâmetros em ordem alfabética, minúsculos, sem zeros à esquerda nos IDs
   * e vírgula literal em languages (pt-br,pt-pt) — senão redireciona 301 e derruba o header Api-Key. */
  function qs(params) {
    return Object.keys(params)
      .filter(function (k) { return params[k] !== undefined && params[k] !== null && params[k] !== ''; })
      .sort()
      .map(function (k) {
        var v = String(params[k]).trim().toLowerCase();
        var enc = k === 'languages'
          ? v.split(',').map(function (x) { return encodeURIComponent(x.trim()); }).join(',')
          : encodeURIComponent(v);
        return k + '=' + enc;
      }).join('&');
  }

  function cleanImdb(id) {
    var s = String(id || '').replace(/^tt/i, '').replace(/^0+/, '').trim();
    return /^\d+$/.test(s) ? s : '';
  }
  function cleanNumId(id) {
    var s = String(id || '').replace(/^0+/, '').trim();
    return /^\d+$/.test(s) ? s : '';
  }

  function normalizeResults(res, item) {
    var out = (res && res.data || []).map(function (d) {
      var a = d.attributes || {}, f = (a.files || [])[0] || {};
      var fd = a.feature_details || {};
      return {
        fileId: f.file_id, fileName: f.file_name || a.release || '', release: a.release || f.file_name || '',
        lang: a.language || '', downloads: a.download_count || 0, hashMatch: !!a.moviehash_match,
        hi: !!a.hearing_impaired, ai: !!(a.ai_translated || a.machine_translated),
        title: [fd.title || fd.movie_name, fd.year].filter(Boolean).join(' · ')
      };
    }).filter(function (x) { return x.fileId; });
    var STOP = /^(mkv|mp4|avi|srt|the|and|of|de|da|do|e|a|o|pt|br|en|eng|por|subs?)$/;
    var tok = function (x) { return String(x || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !STOP.test(w); }); };
    var vt = tok(item.fileName || ''), vs = {};
    vt.forEach(function (w) { vs[w] = 1; });
    out.forEach(function (r) {
      var rt = tok(r.release + ' ' + r.fileName), hit = 0, seen = {};
      rt.forEach(function (w) { if (vs[w] && !seen[w]) { hit++; seen[w] = 1; } });
      r.similarity = vt.length ? hit / vt.length : 0;
      r.sameRelease = r.similarity >= 0.6;
    });
    out.sort(function (a, b) {
      return (b.hashMatch - a.hashMatch) || (Math.round(b.similarity * 5) - Math.round(a.similarity * 5)) || (a.ai - b.ai) || (b.downloads - a.downloads);
    });
    return out;
  }

  function mergeResults(a, b) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (r) {
      if (!seen[r.fileId]) { seen[r.fileId] = 1; out.push(r); }
    });
    out.sort(function (x, y) {
      return (y.hashMatch - x.hashMatch) || (Math.round(y.similarity * 5) - Math.round(x.similarity * 5)) || (x.ai - y.ai) || (y.downloads - x.downloads);
    });
    return out;
  }

  /* item: item do player. Retorna Promise<Array> (com propriedade .searchInfo). */
  function search(item) {
    if (!key()) return Promise.reject(new Error(T("Configure a chave do OpenSubtitles em Configurações › Contas e chaves.")));
    var pref = P.settings.get('subLang');
    var prefLangs = LANGS[pref] || 'pt-br,pt-pt';
    var parsed = P.tmdb.parse(item.fileName || item.subtitle || item.title || '');

    var s0 = item.subSearch || {};
    var subInfoP = s0.resolve ? Promise.resolve(s0.resolve()).catch(function () { return s0; }) : Promise.resolve(s0);
    var metaP = item.meta ? Promise.resolve(item.meta)
      : (!s0.tmdb_id && !s0.imdb_id && !s0.parent_tmdb_id && P.tmdb.enabled() && item.fileName
        ? Promise.race([P.tmdb.lookup(item.fileName), new Promise(function (r) { setTimeout(function () { r(null); }, 3000); })]).catch(function () { return null; })
        : Promise.resolve(null));
    var hashP = item.reader ? osHash(item.reader, item.fileSize).catch(function () { return null; }) : Promise.resolve(null);

    return Promise.all([subInfoP, metaP, hashP, login()]).then(function (arr) {
      var s = arr[0] || {}, meta = arr[1] || null, hash = arr[2] || null;
      if (meta && !item.meta) item.meta = meta;

      var season = s.season_number || (meta && meta.season) || parsed.season || 0;
      var episode = s.episode_number || (meta && meta.episode) || parsed.episode || 0;
      var isEp = !!(season && episode);
      var year = !isEp ? (s.year || (meta && meta.year) || parsed.year || 0) : 0;

      var tmdbId = !isEp ? cleanNumId(s.tmdb_id || (meta && meta.type === 'movie' && meta.id)) : '';
      var imdbId = !isEp ? cleanImdb(s.imdb_id) : '';
      var parentTmdb = isEp ? cleanNumId(s.parent_tmdb_id || (meta && meta.type === 'tv' && meta.id)) : '';
      var parentImdb = isEp ? cleanImdb(s.parent_imdb_id) : '';

      var titles = [];
      var pushTitle = function (t) {
        t = String(t || '').trim();
        if (t && t.length >= 2 && !titles.some(function (x) { return x.toLowerCase() === t.toLowerCase(); })) titles.push(t);
      };
      pushTitle(s.originalQuery);
      pushTitle(meta && meta.original);
      pushTitle(parsed.title);
      pushTitle(s.query);
      pushTitle(meta && meta.title);

      var attempts = [];
      if (hash) {
        var hp = { moviehash: hash };
        if (isEp) { hp.season_number = season; hp.episode_number = episode; }
        attempts.push({ p: hp, desc: T("Hash do arquivo"), isHash: true });
      }
      if (tmdbId) {
        attempts.push({ p: { tmdb_id: tmdbId, type: 'movie' }, desc: T("{0} · TMDB #{1}", titles[0] || item.title, tmdbId) });
      } else if (imdbId) {
        attempts.push({ p: { imdb_id: imdbId, type: 'movie' }, desc: T("{0} · IMDb tt{1}", titles[0] || item.title, imdbId) });
      } else if (parentTmdb) {
        attempts.push({ p: { parent_tmdb_id: parentTmdb, season_number: season, episode_number: episode, type: 'episode' }, desc: T("{0} T{1}E{2} · TMDB #{3}", titles[0] || item.title, season, episode, parentTmdb) });
      } else if (parentImdb) {
        attempts.push({ p: { parent_imdb_id: parentImdb, season_number: season, episode_number: episode, type: 'episode' }, desc: (titles[0] || item.title) + ' ' + P.epCode(season, episode) });
      }

      if (titles.length) {
        var baseQ = { query: titles[0] };
        if (isEp) { baseQ.season_number = season; baseQ.episode_number = episode; baseQ.type = 'episode'; }
        else { baseQ.type = 'movie'; if (year) baseQ.year = year; }
        attempts.push({ p: baseQ, desc: titles[0] + (isEp ? ' ' + P.epCode(season, episode) : (year ? ' (' + year + ')' : '')) });
        if (!isEp && year) {
          attempts.push({ p: { query: titles[0], type: 'movie' }, desc: titles[0] });
        }
        if (titles.length > 1) {
          var altQ = { query: titles[1] };
          if (isEp) { altQ.season_number = season; altQ.episode_number = episode; }
          attempts.push({ p: altQ, desc: titles[1] + (isEp ? ' ' + P.epCode(season, episode) : '') });
        }
      }

      var callApi = function (params, langs) {
        var p = Object.assign({ languages: langs }, params);
        return P.http('GET', base() + '/subtitles?' + qs(p), { json: true, headers: headers(), timeout: 20000 });
      };

      var runForLang = function (langs) {
        var hashHits = [], lastDesc = attempts.length ? attempts[0].desc : '';
        var idx = 0;
        function next() {
          if (idx >= attempts.length) return Promise.resolve({ list: hashHits, desc: lastDesc, langs: langs });
          var a = attempts[idx++];
          lastDesc = a.desc;
          return callApi(a.p, langs).then(function (res) {
            var norm = normalizeResults(res, item);
            if (a.isHash) {
              hashHits = norm;
              if (norm.length >= 5) return { list: norm, desc: a.desc, langs: langs };
              return next().then(function (more) {
                var merged = mergeResults(hashHits, more.list);
                return { list: merged, desc: hashHits.length ? a.desc + ' + ' + more.desc : more.desc, langs: langs };
              });
            }
            if (norm.length) return { list: norm, desc: a.desc, langs: langs };
            return next();
          }, function (err) {
            if (err && (err.status === 401 || err.status === 403 || err.status === 429)) throw err;
            return next();
          });
        }
        return next();
      };

      return runForLang(prefLangs).then(function (r) {
        if (r.list.length || pref === 'eng') return r;
        return runForLang('en').then(function (rEn) {
          if (rEn.list.length) return rEn;
          return r;
        });
      }).then(function (r) {
        var out = r.list || [];
        out.searchInfo = (r.desc || titles[0] || parsed.title || item.title) + ' · ' + r.langs.toUpperCase();
        return out;
      });
    });
  }

  function download(result) {
    return login().then(function () {
      return P.http('POST', base() + '/download', { json: true, body: { file_id: result.fileId, sub_format: 'srt' }, headers: headers() });
    }).then(function (r) {
      if (!r || !r.link) throw new Error((r && r.message) || T("Sem link de download"));
      return P.http('GET', r.link, { responseType: 'arraybuffer', timeout: 30000 }).then(function (buf) {
        return { text: P.decodeBytes(new Uint8Array(buf), 'auto'), remaining: r.remaining, name: r.file_name || result.fileName };
      });
    }).catch(function (e) {
      if (e.status === 406 || e.status === 429) throw new Error(T("Limite diário de downloads do OpenSubtitles atingido. Entrar com usuário e senha aumenta o limite."));
      if (e.status === 401 || e.status === 403) throw new Error(T("Chave do OpenSubtitles inválida ou sem permissão."));
      throw e;
    });
  }

  /* cache das legendas baixadas para itens que não são do USB */
  function cacheGet(id) { return (P.store.get('dlSubs', {})[id]) || []; }
  function cachePut(id, entry) {
    var all = P.store.get('dlSubs', {});
    var list = (all[id] || []).filter(function (e) { return e.name !== entry.name; });
    list.unshift({ name: entry.name, lang: entry.lang, text: entry.text.slice(0, 350000), ts: Date.now() });
    all[id] = list.slice(0, 3);
    var ids = Object.keys(all).sort(function (a, b) { return (all[b][0].ts || 0) - (all[a][0].ts || 0); });
    ids.slice(12).forEach(function (k) { delete all[k]; });
    P.store.set('dlSubs', all);
  }

  P.opensubs = {
    enabled: function () { return !!key(); },
    search: search, download: download, hash: osHash,
    cacheGet: cacheGet, cachePut: cachePut,
    langKey: function (osLang) { return P.langKey(String(osLang || '').replace('pt-br', 'por').replace('pt-pt', 'por').replace(/^zh-(cn|tw)$/, 'chi')); },
    langSuffix: function (osLang) { return { 'pt-br': 'pt-BR', 'pt-pt': 'pt-PT' }[String(osLang).toLowerCase()] || osLang || 'und'; }
  };
})();
