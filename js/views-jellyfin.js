/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Jellyfin: interface no estilo dos apps de streaming.
 * Abas (Início, Filmes, Séries, Minha lista, Buscar), destaque com fundo grande,
 * fileiras por categoria e gênero, página de detalhes com sinopse, elenco, país,
 * idioma original, temporadas/episódios e títulos semelhantes. */
(function () {
  'use strict';
  var el = P.el, ui = P.ui, S = P.settings, esc = P.escapeHtml;
  var V = P.views;
  function J() { return P.sources.jellyfin; }
  function uid() { return J().session().userId; }
  function srv() { return J().session().server; }
  function lite() { return !!S.get('liteMode'); }

  /* ---------------- Textos ---------------- */
  var COUNTRIES = [
    ['US', 'United States of America', T("Estados Unidos")], ['US', 'United States', T("Estados Unidos")], ['US', 'USA', T("Estados Unidos")],
    ['GB', 'United Kingdom', T("Reino Unido")], ['GB', 'UK', T("Reino Unido")], ['BR', 'Brazil', T("Brasil")], ['CA', 'Canada', T("Canadá")],
    ['FR', 'France', T("França")], ['DE', 'Germany', T("Alemanha")], ['IT', 'Italy', T("Itália")], ['ES', 'Spain', T("Espanha")], ['PT', 'Portugal', T("Portugal")],
    ['JP', 'Japan', T("Japão")], ['KR', 'South Korea', T("Coreia do Sul")], ['KR', 'Korea, Republic of', T("Coreia do Sul")], ['KR', 'Korea', T("Coreia do Sul")],
    ['CN', 'China', T("China")], ['HK', 'Hong Kong', T("Hong Kong")], ['TW', 'Taiwan', T("Taiwan")], ['IN', 'India', T("Índia")], ['MX', 'Mexico', T("México")],
    ['AR', 'Argentina', T("Argentina")], ['CL', 'Chile', T("Chile")], ['CO', 'Colombia', T("Colômbia")], ['PE', 'Peru', T("Peru")], ['UY', 'Uruguay', T("Uruguai")],
    ['AU', 'Australia', T("Austrália")], ['NZ', 'New Zealand', T("Nova Zelândia")], ['IE', 'Ireland', T("Irlanda")], ['BE', 'Belgium', T("Bélgica")],
    ['NL', 'Netherlands', T("Países Baixos")], ['SE', 'Sweden', T("Suécia")], ['NO', 'Norway', T("Noruega")], ['DK', 'Denmark', T("Dinamarca")],
    ['FI', 'Finland', T("Finlândia")], ['IS', 'Iceland', T("Islândia")], ['PL', 'Poland', T("Polônia")], ['CZ', 'Czech Republic', T("República Tcheca")],
    ['CZ', 'Czechia', T("República Tcheca")], ['HU', 'Hungary', T("Hungria")], ['AT', 'Austria', T("Áustria")], ['CH', 'Switzerland', T("Suíça")],
    ['RU', 'Russia', T("Rússia")], ['RU', 'Russian Federation', T("Rússia")], ['UA', 'Ukraine', T("Ucrânia")], ['TR', 'Turkey', T("Turquia")], ['TR', 'Türkiye', T("Turquia")],
    ['GR', 'Greece', T("Grécia")], ['IL', 'Israel', T("Israel")], ['EG', 'Egypt', T("Egito")], ['ZA', 'South Africa', T("África do Sul")], ['NG', 'Nigeria', T("Nigéria")],
    ['TH', 'Thailand', T("Tailândia")], ['ID', 'Indonesia', T("Indonésia")], ['PH', 'Philippines', T("Filipinas")], ['MY', 'Malaysia', T("Malásia")],
    ['SG', 'Singapore', T("Singapura")], ['VN', 'Vietnam', T("Vietnã")], ['IR', 'Iran', T("Irã")], ['SA', 'Saudi Arabia', T("Arábia Saudita")],
    ['AE', 'United Arab Emirates', T("Emirados Árabes Unidos")], ['LU', 'Luxembourg', T("Luxemburgo")], ['RO', 'Romania', T("Romênia")], ['BG', 'Bulgaria', T("Bulgária")],
    ['HR', 'Croatia', T("Croácia")], ['RS', 'Serbia', T("Sérvia")], ['CU', 'Cuba', T("Cuba")], ['VE', 'Venezuela', T("Venezuela")], ['MA', 'Morocco', T("Marrocos")],
    ['LB', 'Lebanon', T("Líbano")], ['PK', 'Pakistan', T("Paquistão")], ['BD', 'Bangladesh', T("Bangladesh")], ['MT', 'Malta', T("Malta")], ['HU', 'Hungria', T("Hungria")]
  ];
  function country(s) {
    var k = String(s || '').trim().toLowerCase();
    for (var i = 0; i < COUNTRIES.length; i++) if (COUNTRIES[i][0].toLowerCase() === k || COUNTRIES[i][1].toLowerCase() === k) return COUNTRIES[i][2];
    return String(s || '').trim();
  }
  var LANGS = {
    en: T("Inglês"), pt: T("Português"), es: T("Espanhol"), fr: T("Francês"), de: T("Alemão"), it: T("Italiano"), ja: T("Japonês"), ko: T("Coreano"), zh: T("Chinês (mandarim)"),
    cn: T("Chinês (cantonês)"), ru: T("Russo"), hi: T("Hindi"), sv: T("Sueco"), da: T("Dinamarquês"), no: T("Norueguês"), nb: T("Norueguês"), nl: T("Holandês"), pl: T("Polonês"),
    tr: T("Turco"), th: T("Tailandês"), ar: T("Árabe"), he: T("Hebraico"), fi: T("Finlandês"), cs: T("Tcheco"), hu: T("Húngaro"), el: T("Grego"), id: T("Indonésio"), ms: T("Malaio"),
    vi: T("Vietnamita"), uk: T("Ucraniano"), ro: T("Romeno"), fa: T("Persa"), ta: T("Tâmil"), te: T("Telugo"), tl: T("Tagalo"), is: T("Islandês"), ga: T("Irlandês"), ca: T("Catalão"),
    eu: T("Basco"), gl: T("Galego"), bn: T("Bengali"), ur: T("Urdu"), xx: T("Sem diálogos"),
    hin: T("Hindi"), swe: T("Sueco"), dan: T("Dinamarquês"), nor: T("Norueguês"), dut: T("Holandês"), nld: T("Holandês"), pol: T("Polonês"), tur: T("Turco"), tha: T("Tailandês"),
    ara: T("Árabe"), heb: T("Hebraico"), fin: T("Finlandês"), cze: T("Tcheco"), ces: T("Tcheco"), hun: T("Húngaro"), gre: T("Grego"), ell: T("Grego"), ind: T("Indonésio"), ukr: T("Ucraniano")
  };
  function lang(code) { var k = String(code || '').toLowerCase(); return LANGS[k] || P.langName(code); }
  var GENRES = {
    'action': T("Ação"), 'adventure': T("Aventura"), 'comedy': T("Comédia"), 'drama': T("Drama"), 'science fiction': T("Ficção científica"), 'thriller': T("Suspense"),
    'horror': T("Terror"), 'animation': T("Animação"), 'crime': T("Crime"), 'fantasy': T("Fantasia"), 'romance': T("Romance"), 'mystery': T("Mistério"), 'family': T("Família"),
    'documentary': T("Documentário"), 'war': T("Guerra"), 'history': T("História"), 'music': T("Música"), 'western': T("Faroeste"), 'tv movie': T("Filme para TV"),
    'action & adventure': T("Ação e aventura"), 'sci-fi & fantasy': T("Ficção científica e fantasia"), 'kids': T("Infantil"), 'war & politics': T("Guerra e política"),
    'soap': T("Novela"), 'talk': T("Talk show"), 'news': T("Notícias"), 'reality': T("Reality show"), 'sport': T("Esporte"), 'sports': T("Esporte"), 'musical': T("Musical"),
    'biography': T("Biografia"), 'sci-fi': T("Ficção científica"), 'suspense': T("Suspense"), 'anime': T("Anime"), 'short': 'Curta-metragem', 'mini-series': T("Minissérie")
  };
  function genre(g) { return GENRES[String(g || '').toLowerCase()] || g; }
  var GENRE_ORDER = ['action', 'adventure', 'action & adventure', 'comedy', 'science fiction', 'sci-fi & fantasy', 'drama', 'thriller', 'horror',
    'animation', 'crime', 'fantasy', 'romance', 'mystery', 'family', 'anime', 'documentary', 'war', 'history', 'kids', 'musical', 'western'].map(function (k) { return genre(k).toLowerCase(); });

  /* ---------------- Formatação ---------------- */
  function runtime(t) {
    var m = Math.round((t || 0) / 6e8); if (!m) return '';
    var h = Math.floor(m / 60);
    return h ? h + 'h' + (m % 60 ? ' ' + (m % 60) + 'min' : '') : m + 'min';
  }
  function leftTicks(it) {
    var ud = it.UserData;
    if (!ud || !ud.PlaybackPositionTicks || !it.RunTimeTicks) return 0;
    return Math.max(0, it.RunTimeTicks - ud.PlaybackPositionTicks);
  }
  function pct(it) {
    var ud = it.UserData || {};
    if (ud.PlaybackPositionTicks && it.RunTimeTicks) return ud.PlaybackPositionTicks / it.RunTimeTicks;
    return 0;
  }
  function played(it) { return !!(it.UserData && it.UserData.Played); }
  function stars(r) { return r ? '★ ' + (Math.round(r * 10) / 10).toFixed(1).replace('.', P.dec) : ''; }
  function epCode(it) { return P.epCode(it.ParentIndexNumber != null ? it.ParentIndexNumber : '?', it.IndexNumber != null ? it.IndexNumber : '?', true); }
  function isNew(it) { return it.DateCreated && Date.now() - new Date(it.DateCreated).getTime() < 21 * 864e5; }
  function year(d) { var y = d ? new Date(d).getFullYear() : 0; return y > 1800 ? y : ''; }
  function yearText(it) {
    if (it.Type === 'Series') {
      var a = it.ProductionYear || year(it.PremiereDate);
      if (!a) return '';
      if (it.Status === 'Ended') { var b = year(it.EndDate); return b && b !== a ? a + '–' + b : String(a); }
      return a + (it.Status === 'Continuing' ? '–' : '');
    }
    return String(it.ProductionYear || year(it.PremiereDate) || '');
  }
  /* classificação indicativa no padrão brasileiro (converte as americanas) */
  /* classificação indicativa: brasileira (L–18) e americana (G, PG, PG-13, R, NC-17, Unrated) em selos */
  var US = { 'G': 'g', 'TV-Y': 'g', 'TV-Y7': 'g', 'TV-G': 'g', 'PG': 'pg', 'TV-PG': 'pg', 'PG-13': 'pg13', 'TV-14': 'pg13',
    'R': 'r', 'TV-MA': 'r', 'NC-17': 'nc17', 'NR': 'nr', 'UNRATED': 'nr', 'NOT RATED': 'nr' };
  function brRating(r) {
    var x = String(r || '').trim().toUpperCase().replace(/^BR[-\s]?/, '').replace(/^A(?=[L\d])/, '').replace(/\+$/, '').replace(/\s*ANOS?$/, '');
    if (x === 'LIVRE' || x === 'ER' || x === '0') x = 'L';
    return /^(L|6|10|12|14|16|18)$/.test(x) ? x : null;
  }
  function usRating(r) {
    var u = String(r || '').trim().toUpperCase().replace(/^US[-\s]?/, '');
    return US[u] ? { cls: US[u], text: US[u] === 'nr' ? 'Unrated' : u } : null;
  }
  function ratingBadge(r) {
    var b = brRating(r);
    if (b) return '<span class="cind c' + b + '">' + b + '</span>';
    var u = usRating(r);
    if (u) return '<span class="cind us ' + u.cls + '">' + esc(u.text) + '</span>';
    return '<span class="rate">' + esc(cleanRating(r)) + '</span>';
  }
  P.ratingBadge = ratingBadge;
  var US_TEXT = { g: T("Livre para todos os públicos"), pg: T("Orientação dos pais recomendada"), pg13: T("Não recomendado para menores de 13 anos"),
    r: T("Menores de 17 só acompanhados dos pais"), nc17: T("Proibido para menores de 17 anos"), nr: T("Sem classificação") };
  function cleanRating(r) { return String(r || '').replace(/^(BR|US|GB|PT|DE|FR)-/i, ''); }
  function dateLong(d) {
    return P.fmtDate(d);
  }
  function title(it) { return it.Type === 'Episode' ? (it.SeriesName || it.Name) : it.Name; }

  /* ---------------- Imagens ---------------- */
  function iu(id, type, tag, q) {
    return srv() + '/Items/' + id + '/Images/' + type + (type === 'Backdrop' ? '/0' : '') + '?' + q + '&quality=85' + (tag ? '&tag=' + tag : '');
  }
  function posterImg(it) {
    var t = it.ImageTags || {};
    if (t.Primary && it.Type !== 'Episode') return iu(it.Id, 'Primary', t.Primary, 'fillHeight=330');
    if (it.SeriesId && it.SeriesPrimaryImageTag) return iu(it.SeriesId, 'Primary', it.SeriesPrimaryImageTag, 'fillHeight=330');
    if (t.Primary) return iu(it.Id, 'Primary', t.Primary, 'fillHeight=330');
    return '';
  }
  function wideImg(it) {
    var t = it.ImageTags || {};
    if (it.Type === 'Episode' && t.Primary) return iu(it.Id, 'Primary', t.Primary, 'fillWidth=400');
    if (it.BackdropImageTags && it.BackdropImageTags.length) return iu(it.Id, 'Backdrop', it.BackdropImageTags[0], 'fillWidth=400');
    if (t.Thumb) return iu(it.Id, 'Thumb', t.Thumb, 'fillWidth=400');
    if (it.ParentThumbItemId && it.ParentThumbImageTag) return iu(it.ParentThumbItemId, 'Thumb', it.ParentThumbImageTag, 'fillWidth=400');
    if (it.ParentBackdropItemId && it.ParentBackdropImageTags && it.ParentBackdropImageTags.length) return iu(it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0], 'fillWidth=400');
    if (t.Primary) return iu(it.Id, 'Primary', t.Primary, 'fillWidth=400');
    return '';
  }
  function backdropImg(it, w) {
    if (!it) return '';
    w = w || (lite() ? 960 : 1280);
    if (it.BackdropImageTags && it.BackdropImageTags.length) return iu(it.Id, 'Backdrop', it.BackdropImageTags[0], 'fillWidth=' + w);
    if (it.ParentBackdropItemId && it.ParentBackdropImageTags && it.ParentBackdropImageTags.length) return iu(it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0], 'fillWidth=' + w);
    var t = it.ImageTags || {};
    if (t.Thumb) return iu(it.Id, 'Thumb', t.Thumb, 'fillWidth=' + w);
    return '';
  }
  function logoImg(it) {
    var t = it.ImageTags || {};
    var q = 'maxHeight=200&maxWidth=720';
    if (t.Logo) return iu(it.Id, 'Logo', t.Logo, q);
    if (it.ParentLogoItemId && it.ParentLogoImageTag) return iu(it.ParentLogoItemId, 'Logo', it.ParentLogoImageTag, q);
    return '';
  }
  function personImg(p) { return p.PrimaryImageTag ? iu(p.Id, 'Primary', p.PrimaryImageTag, 'fillHeight=200') : ''; }

  function setLogo(node, it) {
    node.innerHTML = '';
    var txt = el('div.t', { text: title(it) || '' });
    var u = logoImg(it);
    if (!u) { node.appendChild(txt); return; }
    var img = el('img', { alt: '' });
    img.onerror = function () { if (img.parentNode === node) { node.innerHTML = ''; node.appendChild(txt); } };
    img.src = u;
    node.appendChild(img);
  }

  /* ---------------- API ---------------- */
  var FIELDS = 'Overview,Genres,DateCreated,ChildCount,PrimaryImageAspectRatio';
  var IMGQ = { EnableImageTypes: 'Primary,Backdrop,Thumb,Logo', ImageTypeLimit: 1 };
  function qs(o) {
    return Object.keys(o).filter(function (k) { return o[k] !== undefined && o[k] !== null && o[k] !== ''; })
      .map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&');
  }
  function query(p) {
    return J().api('GET', '/Users/' + uid() + '/Items?' + qs(Object.assign({ Recursive: true, Fields: FIELDS, Limit: 24 }, IMGQ, p)));
  }
  function list(p) { return query(p).then(function (r) { return (r && r.Items) || []; }); }
  function resume(types) {
    return J().api('GET', '/Users/' + uid() + '/Items/Resume?' + qs(Object.assign({ Limit: 20, MediaTypes: 'Video', Fields: FIELDS, IncludeItemTypes: types }, IMGQ)))
      .then(function (r) { return (r && r.Items) || []; });
  }
  function nextUp(seriesId) {
    return J().api('GET', '/Shows/NextUp?' + qs(Object.assign({ UserId: uid(), Limit: seriesId ? 1 : 20, Fields: FIELDS, SeriesId: seriesId }, IMGQ)))
      .then(function (r) { return (r && r.Items) || []; });
  }
  function genres(types) {
    return J().api('GET', '/Genres?' + qs({ UserId: uid(), IncludeItemTypes: types, Recursive: true, SortBy: 'SortName' }))
      .then(function (r) { return (r && r.Items) || []; });
  }
  function similar(id) {
    return J().api('GET', '/Items/' + id + '/Similar?' + qs(Object.assign({ UserId: uid(), Limit: 16, Fields: FIELDS }, IMGQ)))
      .then(function (r) { return (r && r.Items) || []; });
  }
  function persons(term) {
    return J().api('GET', '/Persons?' + qs({ UserId: uid(), searchTerm: term, Limit: 16, EnableImageTypes: 'Primary' }))
      .then(function (r) { return (r && r.Items) || []; }).catch(function () { return []; });
  }
  function userAction(kind, it, on) {
    var m = on ? 'POST' : 'DELETE';
    var newPath = kind === 'fav' ? '/UserFavoriteItems/' : '/UserPlayedItems/';
    var oldPath = kind === 'fav' ? '/FavoriteItems/' : '/PlayedItems/';
    return J().api(m, newPath + it.Id + '?userId=' + uid()).catch(function () {
      return J().api(m, '/Users/' + uid() + oldPath + it.Id);
    });
  }
  function seriesTarget(seriesId) {
    return nextUp(seriesId).then(function (r) {
      if (r[0]) return r[0];
      return J().seasons(seriesId).then(function (ss) {
        var s = ss.filter(function (x) { return x.IndexNumber > 0; })[0] || ss[0];
        if (!s) return null;
        return J().episodes(seriesId, s.Id).then(function (eps) { return eps[0] || null; });
      });
    });
  }

  /* ---------------- Ações ---------------- */
  function canPlay(it) { return J().isPlayable(it) || it.Type === 'Series'; }
  function play(it, fromStart) {
    if (!canPlay(it)) return open(it);
    P.app.busy(true);
    var p = it.Type === 'Series'
      ? seriesTarget(it.Id).then(function (ep) { if (!ep) throw new Error(T("Nenhum episódio encontrado nesta série.")); return J().buildQueueFor(ep); })
      : J().buildQueueFor(it);
    p.then(function (r) {
      P.app.busy(false);
      if (fromStart && r.queue[r.index]) r.queue[r.index].resumeMs = 0;
      P.player.open(r.queue, r.index);
    }).catch(function (e) { P.app.busy(false); P.ui.alert(T("Não foi possível reproduzir"), e.message || String(e)); });
  }
  function open(it) {
    var t = it.Type;
    if (t === 'Episode' || t === 'Season') {
      return P.app.go('jellyfin', { mode: 'detail', id: it.SeriesId || it.ParentId, seasonId: t === 'Season' ? it.Id : it.SeasonId, epId: t === 'Episode' ? it.Id : null, title: it.SeriesName || it.Name });
    }
    if (/^(Movie|Series|Video|MusicVideo|Trailer)$/.test(t)) return P.app.go('jellyfin', { mode: 'detail', id: it.Id, title: it.Name });
    if (t === 'Person') return openPerson(it);
    var q = { ParentId: it.Id, Recursive: false };
    var ct = it.CollectionType;
    if (t === 'BoxSet') { q.SortBy = 'PremiereDate,ProductionYear,SortName'; q.SortOrder = 'Ascending'; }
    else if (ct === 'movies') { q.IncludeItemTypes = 'Movie'; q.Recursive = true; }
    else if (ct === 'tvshows') { q.IncludeItemTypes = 'Series'; q.Recursive = true; }
    else if (ct === 'boxsets') { q.IncludeItemTypes = 'BoxSet'; q.Recursive = true; }
    P.app.go('jellyfin', { mode: 'grid', title: it.Name, query: q, fixedSort: t === 'BoxSet' });
  }
  function openPerson(p) {
    P.app.go('jellyfin', { mode: 'grid', title: p.Name, query: { PersonIds: p.Id, IncludeItemTypes: 'Movie,Series', SortBy: 'ProductionYear,SortName', SortOrder: 'Descending' }, fixedSort: true, person: true });
  }

  /* ---------------- Peças visuais ---------------- */
  function makeBackdrop(root) {
    var a = el('div.jf-bd-img'), b = el('div.jf-bd-img');
    var box = el('div.jf-bd', null, [a, b, el('div.jf-bd-shade')]);
    root.appendChild(box);
    var cur = a, url = null, pending = null, timer = null;
    box.set = function (u, now) {
      if (u === url) return;
      url = u; clearTimeout(timer);
      var apply = function () {
        if (!u) { cur.classList.remove('on'); return; }
        var im = new Image(); pending = im;
        im.onload = function () {
          if (pending !== im || !document.body.contains(box)) return;
          var nx = cur === a ? b : a;
          nx.style.backgroundImage = 'url("' + u + '")';
          nx.classList.add('on'); cur.classList.remove('on'); cur = nx;
        };
        im.src = u;
      };
      if (now) apply(); else timer = setTimeout(apply, lite() ? 450 : 260);
    };
    return box;
  }

  function metaHtml(it, extra) {
    var p = [];
    if (isNew(it) && !played(it) && it.Type !== 'BoxSet') p.push('<span class="new">' + (it.Type === 'Episode' ? T("NOVO EPISÓDIO") : 'NOVO') + '</span>');
    var y = it.Type === 'Episode' ? year(it.PremiereDate) : yearText(it);
    if (y) p.push('<span>' + y + '</span>');
    if (it.OfficialRating) { var rb = ratingBadge(it.OfficialRating); if (rb) p.push(rb); }
    if (it.Type === 'Series') { if (it.ChildCount) p.push('<span>' + (it.ChildCount === 1 ? T("1 temporada") : T("{0} temporadas", it.ChildCount)) + '</span>'); }
    else if (it.Type === 'BoxSet') { if (it.ChildCount) p.push(T("<span>{0} títulos</span>", it.ChildCount)); }
    else if (it.RunTimeTicks) p.push('<span>' + runtime(it.RunTimeTicks) + '</span>');
    if (it.CommunityRating) p.push('<span class="star">' + stars(it.CommunityRating) + '</span>');
    if (extra) p = p.concat(extra);
    var left = leftTicks(it);
    if (left && !played(it)) p.push('<span class="left">' + P.escapeHtml(T("faltam {0}", runtime(left))) + '</span>');
    else if (played(it)) p.push('<span class="seen">✓ ' + P.escapeHtml(T("Assistido")) + '</span>');
    return p.join('');
  }

  function infoPanel(box) {
    var logo = el('div.jf-logo'), ep = el('div.jf-ep'), meta = el('div.jf-meta'), gen = el('div.jf-genres'), ov = el('div.jf-ov');
    var act = el('div.jf-actions'), hint = el('div.jf-hint');
    [logo, ep, meta, gen, ov, act, hint].forEach(function (n) { box.appendChild(n); });
    var shown = null, shownMode = '';
    var api = {
      actions: act,
      placeholder: function (t, text) {
        shown = null; shownMode = 'ph';
        box.classList.add('ph');
        logo.innerHTML = ''; logo.appendChild(el('div.t', { text: t }));
        ep.style.display = 'none'; meta.innerHTML = ''; gen.textContent = ''; ov.textContent = text || ''; hint.innerHTML = '';
        act.style.display = 'none';
      },
      show: function (it, o) {
        o = o || {};
        var mode = o.featured ? 'f' : o.play ? 'p' : 'd';
        if (shown === it && shownMode === mode) return;
        var sameItem = shown === it;
        box.classList.remove('ph');
        shown = it; shownMode = mode;
        if (!sameItem) {
          setLogo(logo, it);
          if (it.Type === 'Episode') { ep.textContent = epCode(it) + ' · ' + it.Name; ep.style.display = ''; } else ep.style.display = 'none';
          meta.innerHTML = metaHtml(it);
          gen.textContent = (it.Genres || []).slice(0, 4).map(genre).join('   •   ');
          ov.textContent = it.Overview || (it.Type === 'Episode' ? '' : '');
        }
        act.style.display = o.featured ? '' : 'none';
        if (o.featured) hint.innerHTML = '';
        else if (o.play) hint.innerHTML = '<span class="k">OK</span> ' + P.escapeHtml(T("Assistir")) + ' <span class="k">INFO</span> ' + P.escapeHtml(T("Detalhes"));
        else if (canPlay(it)) hint.innerHTML = '<span class="k">OK</span> ' + P.escapeHtml(T("Detalhes")) + ' <span class="k">▶</span> ' + P.escapeHtml(T("Assistir"));
        else hint.innerHTML = '<span class="k">OK</span> ' + P.escapeHtml(T("Abrir"));
      }
    };
    return api;
  }

  function tile(it, o) {
    o = o || {};
    var wide = !!o.wide;
    var t = el('div.jf-tile.focusable' + (wide ? '.wide' : '') + (o.titled ? '.titled' : ''), { data: { key: 'jf-' + (o.k || '') + it.Id } });
    var art = el('div.jt-art');
    var src = wide ? wideImg(it) : posterImg(it);
    var name = title(it) || '';
    var sub = '';
    if (it.Type === 'Episode') sub = epCode(it) + ' · ' + it.Name;
    else if (wide && leftTicks(it)) sub = T("faltam {0}", runtime(leftTicks(it)));
    else if (!wide) sub = yearText(it);
    art.appendChild(el('div.jt-label', { html: esc(name) + (sub ? '<small>' + esc(sub) + '</small>' : '') }));
    if (!src) art.classList.add('noimg');
    var pc = pct(it);
    if (pc > 0.01 && !played(it)) art.appendChild(el('div.jt-prog', null, el('div', { style: { width: Math.min(100, pc * 100).toFixed(1) + '%' } })));
    if (isNew(it) && !played(it) && it.Type !== 'BoxSet' && it.Type !== 'CollectionFolder') art.appendChild(el('div.jt-new', { text: T("NOVO") }));
    if (played(it)) art.appendChild(el('div.jt-check', { html: P.icon('check') }));
    else if (it.Type === 'Series' && it.UserData && it.UserData.UnplayedItemCount) art.appendChild(el('div.jt-count', { text: String(it.UserData.UnplayedItemCount) }));
    t.appendChild(art);
    if (o.titled) t.appendChild(el('div.jt-name', { text: name }));
    t._load = function () {
      if (t._loaded) return; t._loaded = true;
      if (!src) return;
      var img = el('img', { alt: '' });
      img.onload = function () { img.classList.add('ok'); };
      img.onerror = function () { img.remove(); art.classList.add('noimg'); };
      img.src = src;
      art.insertBefore(img, art.firstChild);
    };
    t._item = it; t._play = !!o.play;
    t._activate = function () { if (o.play) play(it); else open(it); };
    t._onKey = function (n) {
      if ((n === 'Play' || n === 'PlayPause') && canPlay(it)) { play(it); return true; }
      if (n === 'Info' || n === 'Green') { open(it); return true; }
      return false;
    };
    if (o.onFocus) t.addEventListener('navfocus', function () { o.onFocus(it, t); });
    return t;
  }

  function personTile(p) {
    var t = el('div.jf-person.focusable', { data: { key: 'p-' + p.Id } });
    var ph = el('div.jp-ph');
    var src = personImg(p);
    var ini = String(p.Name || '?').split(/\s+/).map(function (w) { return w.charAt(0); }).slice(0, 2).join('').toUpperCase();
    ph.appendChild(el('div.jp-ini', { text: ini }));
    t._load = function () {
      if (t._loaded || !src) return; t._loaded = true;
      var img = el('img', { alt: '' });
      img.onload = function () { img.classList.add('ok'); };
      img.onerror = function () { img.remove(); };
      img.src = src; ph.appendChild(img);
    };
    t.appendChild(ph);
    t.appendChild(el('div.jp-name', { text: p.Name }));
    var role = p.Type === 'Director' ? T("Direção") : p.Type === 'Writer' ? T("Roteiro") : p.Type === 'Producer' ? T("Produção") : p.Role || '';
    if (role) t.appendChild(el('div.jp-role', { text: role }));
    t._activate = function () { openPerson(p); };
    return t;
  }

  /* ---------------- Página com destaque + fileiras ---------------- */
  function makePage(root, kind) {
    document.body.setAttribute('data-jf', kind);
    var bd = makeBackdrop(root);
    var infoBox = el('div.jf-info'), rows = el('div.jf-rows');
    root.appendChild(el('div.jf-browse', null, [infoBox, rows]));
    var page = { root: root, rows: rows, bd: bd, t0: Date.now(), pending: 0, featured: null, autoDone: false, inRows: false, pool: [] };
    page.info = infoPanel(infoBox);

    page.loadVisible = function (scrollTop) {
      var st = scrollTop === undefined ? rows.scrollTop : scrollTop;
      var top = st - 150, bottom = st + rows.clientHeight + 380, w = rows.clientWidth + 450;
      P.$$('.jf-tile, .jf-person', rows).forEach(function (t) {
        if (t._loaded) return;
        var y = t.offsetTop; if (y + t.offsetHeight < top || y > bottom) return;
        var x = t.offsetLeft - (t.parentNode.scrollLeft || 0); if (x > w) return;
        t._load();
      });
    };
    rows.addEventListener('scroll', P.debounce(function () { page.loadVisible(); }, 120));

    page.onTile = function (it, t) {
      page.inRows = true;
      page.info.show(it, { play: t._play });
      bd.set(backdropImg(it));
      var sec = t.closest('.jf-row');
      var target = sec.classList.contains('grid') ? t.offsetTop - 70 : sec.offsetTop - 4;
      target = Math.max(0, target);
      rows.scrollTop = target;
      setTimeout(function () { page.loadVisible(target); }, 40);
    };

    page.autoFocus = function (node) {
      if (page.autoDone || !node || !document.body.contains(node)) return;
      if (P.nav.depth() > 1) return;
      var cur = P.nav.current();
      if (cur && !cur.classList.contains('menu-item')) { page.autoDone = true; return; }
      if (Date.now() - page.t0 > 7000) return;
      page.autoDone = true;
      P.nav.focus(node);
    };

    page.add = function (titleText, loader, o) {
      o = o || {};
      var track = el('div.jf-track');
      var sec = el('section.jf-row.pending', null, [el('h2', { text: titleText }), track]);
      (o.into || rows).appendChild(sec);
      page.pending++;
      var done = function () {
        page.pending--;
        if (!page.pending) {
          if (!page.featured) page.pickFeatured(page.pool, true);
          if (!page.featured) page.autoFocus(rows.querySelector('.jf-tile'));
        }
      };
      Promise.resolve().then(loader).then(function (items) {
        items = (items || []).filter(o.filter || function () { return true; });
        if (!document.body.contains(sec)) return done();
        if (items.length < (o.min || 1)) { sec.remove(); return done(); }
        sec.classList.remove('pending');
        items.forEach(function (it) {
          track.appendChild(o.person ? personTile(it) : tile(it, { wide: o.wide, play: o.play, k: o.k, onFocus: page.onTile }));
        });
        if (o.person) P.$$('.jf-person', track).forEach(function (pt) { pt.addEventListener('navfocus', function () { page.inRows = true; rows.scrollTop = Math.max(0, sec.offsetTop - 4); setTimeout(function () { page.loadVisible(); }, 40); }); });
        if (o.feature) { page.pool = page.pool.concat(items); page.pickFeatured(items); }
        page.loadVisible();
        done();
      }).catch(function () { sec.remove(); done(); });
      return sec;
    };

    page.pickFeatured = function (items, any) {
      if (page.featured || !page.featureEnabled) return;
      var c = (items || []).filter(function (it) {
        return it.BackdropImageTags && it.BackdropImageTags.length && it.Overview && /^(Movie|Series)$/.test(it.Type);
      });
      var fresh = c.filter(function (it) { return !played(it); });
      var pool = (fresh.length ? fresh : c).slice(0, 10);
      if (!pool.length) return;
      page.setFeatured(pool[Math.floor(Math.random() * pool.length)]);
    };

    page.setFeatured = function (it) {
      page.featured = it;
      var act = page.info.actions;
      act.innerHTML = '';
      var left = leftTicks(it);
      var bPlay = el('div.btn.primary.focusable', { html: P.icon('play') + '<span>' + (left ? T("Continuar") : T("Assistir")) + '</span>', data: { key: 'feat-play' } });
      bPlay._activate = function () { play(it); };
      var bInfo = el('div.btn.ghost.focusable', { html: T("{0}<span>Mais informações</span>", P.icon('info')), data: { key: 'feat-info' } });
      bInfo._activate = function () { open(it); };
      act.appendChild(bPlay); act.appendChild(bInfo);
      (page.extraActions || []).forEach(function (b) { act.appendChild(b); });
      P.$$('.btn', act).forEach(function (b) {
        b.addEventListener('navfocus', function () {
          page.inRows = false;
          page.info.show(it, { featured: true });
          bd.set(backdropImg(it));
          rows.scrollTop = 0;
        });
      });
      if (!page.inRows) { page.info.show(it, { featured: true }); bd.set(backdropImg(it), true); }
      page.autoFocus(bPlay);
    };

    page.addGenres = function (types, max) {
      var holder = el('div');
      rows.appendChild(holder);
      page.pending++;
      genres(types).then(function (gs) {
        var seen = {};
        gs = gs.map(function (g) { return { id: g.Id, name: genre(g.Name) }; }).filter(function (g) {
          var k = g.name.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true;
        });
        gs.sort(function (a, b) {
          var ia = GENRE_ORDER.indexOf(a.name.toLowerCase()), ib = GENRE_ORDER.indexOf(b.name.toLowerCase());
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
        gs.slice(0, max).forEach(function (g) {
          page.add(g.name, function () { return list({ GenreIds: g.id, IncludeItemTypes: types, SortBy: 'Random', Limit: 20 }); }, { into: holder, min: 3, k: 'g' + g.id.slice(0, 6) });
        });
        page.pending--;
      }).catch(function () { page.pending--; });
    };
    return page;
  }

  /* ---------------- Abas (na barra do topo) ---------------- */
  var TABS = [['home', T("Início")], ['movies', T("Filmes")], ['series', T("Séries")], ['mylist', T("Minha lista")], ['search', T("Buscar")]];
  function mountTabs(active) {
    var top = document.getElementById('topbar');
    var bar = el('div.jf-tabs.view-extra');
    TABS.forEach(function (t) {
      var b = el('div.jf-tab.focusable' + (t[0] === active ? '.active' : ''), { data: { key: 'tab-' + t[0] }, html: (t[0] === 'search' ? P.icon('search') : '') + '<span>' + t[1] + '</span>' });
      b._activate = function () { if (t[0] !== active) { P.store.set('jfTab', t[0]); P.app.replace('jellyfin', { tab: t[0] }); } };
      bar.appendChild(b);
    });
    var s = J().session();
    var out = el('div.jf-tab.icon.focusable', { data: { key: 'tab-out' }, html: P.icon('logout') });
    out._activate = function () {
      ui.confirm(T("Sair do Jellyfin?"), T("Conectado a {0} como {1}.", s.serverName, s.userName), [{ label: T("Sair"), danger: true, fn: function () { J().logout(); P.app.refresh(); } }, { label: T("Cancelar"), primary: true }]);
    };
    bar.appendChild(el('div.jf-who', { text: s.userName }));
    bar.appendChild(out);
    top.insertBefore(bar, top.firstChild);
  }

  function allBtn(label, q) {
    var b = el('div.btn.ghost.focusable', { html: P.icon('grid') + '<span>' + label + '</span>', data: { key: 'feat-all' } });
    b._activate = function () { P.app.go('jellyfin', { mode: 'grid', title: label, query: q }); };
    return b;
  }

  function renderBrowse(root, tab) {
    mountTabs(tab);
    if (tab === 'mylist') return renderGrid(root, { title: T("Minha lista"), query: { Filters: 'IsFavorite', IncludeItemTypes: 'Movie,Series', SortBy: 'DateCreated', SortOrder: 'Descending' }, mylist: true }, 'browse');
    if (tab === 'search') return renderSearch(root);
    var page = makePage(root, 'browse');
    page.featureEnabled = true;
    page.info.placeholder(J().session().serverName, '');
    if (tab === 'movies') {
      page.extraActions = [allBtn(T("Todos os filmes"), { IncludeItemTypes: 'Movie' })];
      page.add(T("Continuar assistindo"), function () { return resume('Movie'); }, { wide: true, play: true, k: 'r' });
      page.add(T("Adicionados recentemente"), function () { return list({ IncludeItemTypes: 'Movie', SortBy: 'DateCreated', SortOrder: 'Descending' }); }, { feature: true, k: 'a' });
      page.add(T("Ainda não assistidos"), function () { return list({ IncludeItemTypes: 'Movie', Filters: 'IsUnplayed', SortBy: 'Random' }); }, { feature: true, k: 'u' });
      page.add(T("Mais bem avaliados"), function () { return list({ IncludeItemTypes: 'Movie', SortBy: 'CommunityRating', SortOrder: 'Descending', MinCommunityRating: 6.5 }); }, { k: 't' });
      page.add(T("Lançamentos"), function () { return list({ IncludeItemTypes: 'Movie', SortBy: 'PremiereDate', SortOrder: 'Descending' }); }, { k: 'l' });
      page.addGenres('Movie', 12);
      page.add(T("Coleções"), function () { return list({ IncludeItemTypes: 'BoxSet', SortBy: 'SortName' }); }, { k: 'c' });
      return;
    }
    if (tab === 'series') {
      page.extraActions = [allBtn(T("Todas as séries"), { IncludeItemTypes: 'Series' })];
      page.add(T("Próximos episódios"), function () { return nextUp(); }, { wide: true, play: true, k: 'n' });
      page.add(T("Continuar assistindo"), function () { return resume('Episode'); }, { wide: true, play: true, k: 'r' });
      page.add(T("Novos episódios"), function () { return list({ IncludeItemTypes: 'Episode', SortBy: 'DateCreated', SortOrder: 'Descending', Limit: 20 }); }, { wide: true, play: true, k: 'e' });
      page.add(T("Séries adicionadas recentemente"), function () { return list({ IncludeItemTypes: 'Series', SortBy: 'DateCreated', SortOrder: 'Descending' }); }, { feature: true, k: 'a' });
      page.add(T("Mais bem avaliadas"), function () { return list({ IncludeItemTypes: 'Series', SortBy: 'CommunityRating', SortOrder: 'Descending', MinCommunityRating: 6.5 }); }, { feature: true, k: 't' });
      page.addGenres('Series', 12);
      return;
    }
    // Início
    page.add(T("Continuar assistindo"), function () { return resume(); }, { wide: true, play: true, k: 'r' });
    page.add(T("Próximos episódios"), function () { return nextUp(); }, { wide: true, play: true, k: 'n' });
    page.add(T("Adicionados recentemente"), function () { return list({ IncludeItemTypes: 'Movie,Series', SortBy: 'DateCreated', SortOrder: 'Descending' }); }, { feature: true, k: 'a' });
    page.add(T("Minha lista"), function () { return list({ IncludeItemTypes: 'Movie,Series', Filters: 'IsFavorite', SortBy: 'DateCreated', SortOrder: 'Descending' }); }, { k: 'f' });
    page.add(T("Mais bem avaliados"), function () { return list({ IncludeItemTypes: 'Movie,Series', SortBy: 'CommunityRating', SortOrder: 'Descending', MinCommunityRating: 7 }); }, { feature: true, k: 't' });
    page.addGenres('Movie,Series', 8);
    page.add(T("Lançamentos"), function () { return list({ IncludeItemTypes: 'Movie', SortBy: 'PremiereDate', SortOrder: 'Descending' }); }, { k: 'l' });
    page.add(T("Coleções"), function () { return list({ IncludeItemTypes: 'BoxSet', SortBy: 'SortName' }); }, { k: 'c' });
    page.add(T("Assistidos recentemente"), function () { return list({ IncludeItemTypes: 'Movie,Episode', Filters: 'IsPlayed', SortBy: 'DatePlayed', SortOrder: 'Descending' }); }, { wide: true, k: 'w' });
    page.add(T("Bibliotecas"), function () { return J().views(); }, { wide: true, k: 'v' });
  }

  /* ---------------- Grade (biblioteca, coleção, gênero, pessoa, Minha lista) ---------------- */
  var SORTS = [
    ['SortName', 'Ascending', T("Nome (A–Z)")], ['DateCreated', 'Descending', T("Adicionados")], ['PremiereDate', 'Descending', T("Lançamento")],
    ['CommunityRating', 'Descending', T("Nota")], ['Random', 'Ascending', T("Aleatório")]
  ];
  function renderGrid(root, params, kind) {
    var page = makePage(root, kind || 'grid');
    page.info.placeholder(params.title, params.mylist ? T("Os títulos que você marcar com ♥ Minha lista aparecem aqui.") : '');
    var sortIdx = Math.max(0, SORTS.map(function (s) { return s[0]; }).indexOf(P.store.get('jfSort', 'SortName')));
    var head = el('div.jf-grid-head');
    var count = el('span.cnt');
    head.appendChild(el('h2', { text: params.title }));
    head.appendChild(count);
    var sortBtn = null;
    if (!params.fixedSort) {
      sortBtn = el('div.jf-chip.focusable', { data: { key: 'grid-sort' }, html: P.icon('sort') + '<span>' + SORTS[sortIdx][2] + '</span>' });
      sortBtn._activate = function () { P.store.set('jfSort', SORTS[(sortIdx + 1) % SORTS.length][0]); P.app.refresh(); };
      sortBtn.addEventListener('navfocus', function () { page.rows.scrollTop = 0; });
      head.appendChild(sortBtn);
    }
    var grid = el('div.jf-grid');
    var sec = el('section.jf-row.grid', null, [head, grid]);
    page.rows.appendChild(sec);
    grid.appendChild(ui.loading());
    var total = 0, loaded = 0, busy = false;
    var load = function () {
      if (busy) return; busy = true;
      var q = Object.assign({ StartIndex: loaded, Limit: 60 }, params.query);
      if (!params.fixedSort) { q.SortBy = SORTS[sortIdx][0] + (SORTS[sortIdx][0] === 'SortName' ? '' : ',SortName'); q.SortOrder = SORTS[sortIdx][1]; }
      if (!q.SortBy) q.SortBy = 'SortName';
      query(q).then(function (r) {
        busy = false;
        if (!loaded) grid.innerHTML = '';
        var items = (r && r.Items) || [];
        total = r.TotalRecordCount || items.length;
        count.textContent = total === 1 ? T("1 título") : T("{0} títulos", total);
        items.forEach(function (it, i) {
          var t = tile(it, { k: 'g', onFocus: function (x, tt) { page.onTile(x, tt); if (loaded < total && tt._idx > loaded - 14) load(); } });
          t._idx = loaded + i;
          grid.appendChild(t);
        });
        loaded += items.length;
        if (!total) grid.appendChild(ui.empty(params.mylist ? 'star' : 'folder', params.mylist ? T("Sua lista está vazia") : T("Nada por aqui"), params.mylist ? T("Abra um filme ou série e use o botão ♥ Minha lista.") : ''));
        page.loadVisible();
        if (loaded === items.length) {
          var first = grid.querySelector('.jf-tile');
          if (first && first._item) page.info.show(first._item, { play: false });
          if (first && first._item) page.bd.set(backdropImg(first._item), true);
          page.autoFocus(first || sortBtn);
        }
      }).catch(function (e) { busy = false; grid.innerHTML = ''; grid.appendChild(ui.empty('server', T("Erro ao falar com o servidor"), e.message || String(e))); });
    };
    load();
  }

  /* ---------------- Busca ---------------- */
  function renderSearch(root) {
    var page = makePage(root, 'browse');
    page.info.placeholder(T("Buscar"), T("Digite o nome de um filme, série, episódio ou pessoa. Os resultados aparecem enquanto você digita."));
    var f = ui.input({ label: '', placeholder: T("Filmes, séries, episódios, pessoas…"), value: P.store.get('jfLastSearch', '') });
    f.classList.add('jf-search');
    var inp = f.querySelector('input');
    inp.dataset.key = 'search-input';
    inp.addEventListener('navfocus', function () { page.rows.scrollTop = 0; });
    var top = el('section.jf-row.search-row', null, [f]);
    var res = el('div');
    page.rows.appendChild(top);
    page.rows.appendChild(res);
    var last = null;
    var run = function () {
      var term = inp.value.trim();
      if (term === last) return; last = term;
      P.store.set('jfLastSearch', term);
      res.innerHTML = '';
      if (term.length < 2) return explore();
      var mine = term;
      var hold = el('div'); res.appendChild(hold);
      var add = function (t, items, o) {
        if (!items.length) return;
        var g = el('div.jf-grid');
        var sec = el('section.jf-row.grid', null, [el('div.jf-grid-head', null, [el('h2', { text: t }), el('span.cnt', { text: String(items.length) })]), g]);
        items.forEach(function (it) { g.appendChild(o && o.person ? personTile(it) : tile(it, { k: 's', onFocus: page.onTile })); });
        hold.appendChild(sec);
      };
      Promise.all([
        list({ searchTerm: term, IncludeItemTypes: 'Movie,Series', Limit: 36 }).catch(function () { return []; }),
        list({ searchTerm: term, IncludeItemTypes: 'Episode', Limit: 18 }).catch(function () { return []; }),
        persons(term)
      ]).then(function (r) {
        if (mine !== last || !document.body.contains(hold)) return;
        add(T("Filmes e séries"), r[0]);
        add(T("Pessoas"), r[2].filter(function (p) { return p.Name; }), { person: true });
        add(T("Episódios"), r[1]);
        if (!r[0].length && !r[1].length && !r[2].length) hold.appendChild(ui.empty('search', T("Nada encontrado para \"{0}\"", term), T("Confira a grafia ou tente outro nome.")));
        P.$$('.jf-person', hold).forEach(function (pt) { pt.addEventListener('navfocus', function () { page.rows.scrollTop = Math.max(0, pt.offsetTop - 70); setTimeout(function () { page.loadVisible(); }, 40); }); });
        page.loadVisible();
      });
    };
    var explore = function () {
      var sec = el('section.jf-row.grid', null, [el('div.jf-grid-head', null, [el('h2', { text: T("Explorar por gênero") })])]);
      var chips = el('div.jf-chips'); sec.appendChild(chips);
      res.appendChild(sec);
      genres('Movie,Series').then(function (gs) {
        var seen = {};
        gs.forEach(function (g) {
          var name = genre(g.Name), k = name.toLowerCase();
          if (seen[k]) return; seen[k] = 1;
          var c = el('div.jf-chip.focusable', { text: name, data: { key: 'gen-' + g.Id } });
          c._activate = function () { P.app.go('jellyfin', { mode: 'grid', title: name, query: { GenreIds: g.Id, IncludeItemTypes: 'Movie,Series' } }); };
          chips.appendChild(c);
        });
      }).catch(function () { });
    };
    inp.addEventListener('input', P.debounce(run, 550));
    inp._submit = run;
    run();
    setTimeout(function () { page.autoFocus(inp); }, 50);
  }

  /* ---------------- Detalhes ---------------- */
  function bestSource(it) {
    var vw = function (m) { var v = (m.MediaStreams || []).filter(function (x) { return x.Type === 'Video'; })[0]; return v ? (v.Width || 0) : 0; };
    var s = (it.MediaSources || []).slice();
    s.sort(function (a, b) { return (vw(b) - vw(a)) || ((b.Bitrate || 0) - (a.Bitrate || 0)); });
    return s[0] || null;
  }
  function codecName(c) {
    c = String(c || '').toLowerCase();
    return { hevc: 'HEVC', h265: 'HEVC', h264: 'H.264', avc: 'H.264', av1: 'AV1', vp9: 'VP9', vp8: 'VP8', mpeg2video: 'MPEG-2', mpeg4: 'MPEG-4', vc1: 'VC-1',
      eac3: T("Dolby Digital+"), ac3: T("Dolby Digital"), truehd: T("Dolby TrueHD"), dts: 'DTS', aac: 'AAC', mp3: 'MP3', flac: 'FLAC', opus: 'Opus', vorbis: 'Vorbis',
      pcm_s16le: 'PCM', pcm_s24le: 'PCM' }[c] || c.toUpperCase();
  }
  function channels(n) { return n >= 8 ? '7.1' : n >= 6 ? '5.1' : n === 2 ? T("estéreo") : n === 1 ? 'mono' : n ? T("{0} canais", n) : ''; }
  function rangeName(v) {
    var r = String((v && (v.VideoRangeType || v.VideoRange)) || '');
    if (/HDR10Plus/i.test(r)) return 'HDR10+';
    if (/DOVIWithHDR10/i.test(r)) return T("Dolby Vision · HDR10");
    if (/DOVI/i.test(r)) return T("Dolby Vision");
    if (/HDR10/i.test(r)) return 'HDR10';
    if (/HLG/i.test(r)) return 'HLG';
    if (/^HDR$/i.test(r)) return 'HDR';
    return '';
  }
  function tech(ms) {
    var out = { badges: [], video: '', audio: [], subs: [], tv: '' };
    if (!ms) return out;
    var st = ms.MediaStreams || [];
    var v = st.filter(function (x) { return x.Type === 'Video'; })[0];
    var au = st.filter(function (x) { return x.Type === 'Audio'; });
    var sb = st.filter(function (x) { return x.Type === 'Subtitle'; });
    if (v) {
      var w = v.Width || 0;
      out.badges.push(w >= 3800 ? '4K' : w >= 1900 ? T("Full HD") : w >= 1260 ? 'HD' : 'SD');
      var rn = rangeName(v); if (rn) out.badges.push(rn.replace(T(" · HDR10"), ''));
      out.video = [w && v.Height ? w + '×' + v.Height : '', codecName(v.Codec) + (v.BitDepth > 8 ? T(" {0} bits", v.BitDepth) : ''), rn,
        v.RealFrameRate ? T("{0} fps", String(Math.round(v.RealFrameRate * 100) / 100).replace('.', P.dec)) : ''].filter(Boolean).join(' · ');
    }
    var main = au.filter(function (a) { return a.IsDefault; })[0] || au[0];
    if (main) {
      var atmos = /atmos/i.test((main.DisplayTitle || '') + ' ' + (main.Profile || ''));
      out.badges.push(atmos ? T("Dolby Atmos") : codecName(main.Codec));
      var ch = channels(main.Channels); if (ch && ch !== T("estéreo") && ch !== 'mono') out.badges.push(ch);
    }
    var seenA = {};
    au.forEach(function (a) {
      var t = lang(a.Language) + ' (' + [codecName(a.Codec), channels(a.Channels)].filter(Boolean).join(' ') + ')';
      if (!seenA[t]) { seenA[t] = 1; out.audio.push(t); }
    });
    var seenS = {};
    sb.forEach(function (s) {
      var t = lang(s.Language) + (s.IsForced ? T(" (forçada)") : '');
      if (!seenS[t]) { seenS[t] = 1; out.subs.push(t); }
    });
    var badA = au.length && au.every(function (a) { return /^(dts|dca|truehd|mlp)/i.test(a.Codec || ''); });
    var badV = v ? P.tv.videoProblem(v.Codec, v.Width, v.BitDepth, v.VideoRangeType) : '';
    out.tv = badV ? T("O servidor converte o vídeo ({0} não toca direto na TV)", badV)
      : badA ? T("Vídeo direto; o servidor converte o áudio {0}, que a TV não decodifica", codecName(au[0].Codec))
        : T("Reprodução direta, sem conversão");
    out.size = ms.Size || 0; out.bitrate = ms.Bitrate || 0; out.file = (ms.Path || '').split(/[\\/]/).pop();
    return out;
  }

  function btn(icon, label, cls, key, fn) {
    var b = el('div.btn.focusable' + (cls ? '.' + cls : ''), { data: { key: key }, html: P.icon(icon) + '<span>' + esc(label) + '</span>' });
    b._activate = fn;
    b.setLabel = function (ic, l) { b.innerHTML = P.icon(ic) + '<span>' + esc(l) + '</span>'; };
    return b;
  }

  function renderDetail(root, params) {
    document.body.setAttribute('data-jf', 'detail');
    var bd = makeBackdrop(root);
    bd.classList.add('detail');
    var box = el('div.jfd');
    root.appendChild(box);
    box.appendChild(ui.loading());
    var view = document.getElementById('view');
    var onScroll = function () {
      if (!document.body.contains(box)) { view.removeEventListener('scroll', onScroll); return; }
      bd.classList.toggle('dim', view.scrollTop > 240);
    };
    view.addEventListener('scroll', onScroll);
    var t0 = Date.now();
    var autoFocus = function (node) {
      if (!node || P.nav.depth() > 1 || Date.now() - t0 > 7000) return;
      var cur = P.nav.current();
      if (cur && !cur.classList.contains('menu-item')) return;
      P.nav.focus(node);
    };
    J().item(params.id).then(function (it) {
      box.innerHTML = '';
      bd.set(backdropImg(it, lite() ? 1280 : 1600), true);
      buildDetail(box, it, params, autoFocus);
    }).catch(function (e) {
      box.innerHTML = '';
      box.appendChild(ui.empty('server', T("Erro ao falar com o servidor"), e.message || String(e)));
    });
  }

  function buildDetail(box, it, params, autoFocus) {
    var isSeries = it.Type === 'Series';
    var ms = bestSource(it);
    var tc = tech(ms);
    var top = el('div.jfd-top'), main = el('div.jfd-main'), side = el('div.jfd-side');
    top.appendChild(main); top.appendChild(side);
    box.appendChild(top);

    var logo = el('div.jf-logo.big'); setLogo(logo, it); main.appendChild(logo);
    var meta = el('div.jf-meta.jfd-meta', { html: metaHtml(it, it.CriticRating ? ['<span class="critic">🍅 ' + it.CriticRating + '%</span>'] : null) + ui.badgesHtml(tc.badges) });
    main.appendChild(meta);
    if (it.Taglines && it.Taglines[0]) main.appendChild(el('div.jfd-tag', { text: it.Taglines[0] }));
    if (it.Overview) main.appendChild(el('div.jfd-ov', { text: it.Overview }));

    var actions = el('div.jfd-actions');
    main.appendChild(actions);
    var resumeLine = el('div.jfd-resume');
    main.appendChild(resumeLine);

    var view = document.getElementById('view');
    var toTop = function () { view.scrollTop = 0; };
    var primary;
    if (isSeries) {
      primary = btn('play', T("Assistir"), 'primary', 'd-play', function () { if (primary._ep) play(primary._ep); else play(it); });
      actions.appendChild(primary);
      seriesTarget(it.Id).then(function (ep) {
        if (!ep || !document.body.contains(primary)) return;
        primary._ep = ep;
        var started = pct(ep) > 0.01;
        var any = started || (it.UserData && it.UserData.PlayedPercentage > 0) || (it.UserData && it.UserData.UnplayedItemCount != null && it.RecursiveItemCount && it.UserData.UnplayedItemCount < it.RecursiveItemCount);
        primary.setLabel('play', (started ? T("Continuar ") : T("Assistir ")) + epCode(ep));
        if (started) setResume(ep, epCode(ep) + ' · ' + ep.Name);
        else if (any) resumeLine.innerHTML = T("<div class=\"rl-t\">Próximo: {0}</div>", esc(epCode(ep) + ' · ' + ep.Name));
      }).catch(function () { });
    } else {
      var left = leftTicks(it);
      primary = btn('play', left ? T("Continuar") : T("Assistir"), 'primary', 'd-play', function () { play(it); });
      actions.appendChild(primary);
      if (left) {
        actions.appendChild(btn('restart', T("Do início"), 'ghost', 'd-start', function () { play(it, true); }));
        setResume(it, '');
      }
    }
    function setResume(x, label) {
      var pos = x.UserData.PlaybackPositionTicks;
      resumeLine.innerHTML = T("<div class=\"rl-bar\"><div style=\"width:{0}%\"></div></div><div class=\"rl-t\">{1}parou em {2} · faltam {3}</div>", (pct(x) * 100).toFixed(1), label ? esc(label) + ' · ' : '', P.fmtTime(pos / 1e4), runtime(leftTicks(x)));
    }
    if (it.LocalTrailerCount) {
      actions.appendChild(btn('film', 'Trailer', 'ghost', 'd-trailer', function () {
        P.app.busy(true);
        J().api('GET', '/Users/' + uid() + '/Items/' + it.Id + '/LocalTrailers').then(function (tr) {
          P.app.busy(false);
          if (!tr || !tr.length) return P.toast(T("Trailer não encontrado"));
          P.player.open([J().makeItem(tr[0])], 0);
        }).catch(function (e) { P.app.busy(false); P.ui.alert(T("Erro"), e.message); });
      }));
    }
    var ud = it.UserData || (it.UserData = {});
    var bSeen = btn(ud.Played ? 'check' : 'eye', ud.Played ? T("Assistido") : T("Marcar como assistido"), 'ghost' + (ud.Played ? '.on' : ''), 'd-seen', function () {
      var on = !ud.Played;
      userAction('played', it, on).then(function () {
        ud.Played = on;
        bSeen.setLabel(on ? 'check' : 'eye', on ? T("Assistido") : T("Marcar como assistido"));
        bSeen.classList.toggle('on', on);
        P.toast(on ? T("Marcado como assistido") : T("Marcado como não assistido"));
      }).catch(function (e) { P.toast(T("Não foi possível: {0}", e.message)); });
    });
    var bFav = btn(ud.IsFavorite ? 'heartf' : 'heart', ud.IsFavorite ? T("Na minha lista") : T("Minha lista"), 'ghost' + (ud.IsFavorite ? '.on' : ''), 'd-fav', function () {
      var on = !ud.IsFavorite;
      userAction('fav', it, on).then(function () {
        ud.IsFavorite = on;
        bFav.setLabel(on ? 'heartf' : 'heart', on ? T("Na minha lista") : T("Minha lista"));
        bFav.classList.toggle('on', on);
        P.toast(on ? T("Adicionado à Minha lista") : T("Removido da Minha lista"));
      }).catch(function (e) { P.toast(T("Não foi possível: {0}", e.message)); });
    });
    actions.appendChild(bSeen); actions.appendChild(bFav);
    P.$$('.btn', actions).forEach(function (b) { b.addEventListener('navfocus', toTop); });

    /* coluna lateral */
    var people = it.People || [];
    var actors = people.filter(function (p) { return p.Type === 'Actor' || p.Type === 'GuestStar'; });
    var directors = people.filter(function (p) { return p.Type === 'Director'; });
    var writers = people.filter(function (p) { return p.Type === 'Writer'; });
    var names = function (arr, n) { return arr.slice(0, n).map(function (p) { return p.Name; }).join(', ') + (arr.length > n ? T(", mais") : ''); };
    var kv = function (parent, k, v) {
      var vn = el('span.v', { text: v || '' });
      var row = el('div.kv', null, [el('span.k', { text: k + ': ' }), vn]);
      if (!v) row.style.display = 'none';
      parent.appendChild(row);
      vn.set = function (t) { vn.textContent = t; row.style.display = t ? '' : 'none'; };
      return vn;
    };
    var countries = (it.ProductionLocations || []).map(country).filter(Boolean);
    var audioMain = ms && (ms.MediaStreams || []).filter(function (x) { return x.Type === 'Audio'; })[0];
    kv(side, T("Elenco"), names(actors, 4));
    kv(side, isSeries ? T("Criação") : T("Direção"), names(isSeries ? (directors.length ? directors : writers) : directors, 2));
    kv(side, T("Gêneros"), (it.Genres || []).map(genre).join(', '));
    var sideCountry = kv(side, T("País de origem"), countries.join(', '));
    var sideLang = kv(side, T("Idioma original"), '');
    kv(side, isSeries ? T("Emissora") : T("Estúdio"), (it.Studios || []).slice(0, 2).map(function (s) { return s.Name; }).join(', '));
    if (it.OriginalTitle && it.OriginalTitle !== it.Name) kv(side, T("Título original"), it.OriginalTitle);

    /* seções */
    var focusEp = null;
    if (isSeries) {
      var sec = el('section.jfd-sec', null, [el('h2', { text: T("Episódios") })]);
      var pills = el('div.jfd-seasons'), eps = el('div.jfd-eps');
      sec.appendChild(pills); sec.appendChild(eps);
      box.appendChild(sec);
      var activeSeason = null;
      var loadSeason = function (s, epId) {
        if (activeSeason === s.Id) return;
        activeSeason = s.Id;
        P.$$('.season-pill', pills).forEach(function (p) { p.classList.toggle('active', p._season === s); });
        eps.innerHTML = ''; eps.appendChild(ui.loading());
        J().episodes(it.Id, s.Id).then(function (list_) {
          if (activeSeason !== s.Id || !document.body.contains(eps)) return;
          eps.innerHTML = '';
          var queue = list_.map(J().makeItem);
          list_.forEach(function (e, i) {
            var r = epRow(e, i, queue);
            eps.appendChild(r);
            if (epId && e.Id === epId) focusEp = r;
          });
          if (!list_.length) eps.appendChild(ui.empty('film', T("Nenhum episódio nesta temporada"), ''));
          if (focusEp && epId) { var fe = focusEp; setTimeout(function () { var c = P.nav.current(); if (document.body.contains(fe) && P.nav.depth() <= 1 && !(c && c.classList.contains('jfe'))) P.nav.focus(fe); }, 60); }
        }).catch(function () { eps.innerHTML = ''; });
      };
      J().seasons(it.Id).then(function (ss) {
        if (!document.body.contains(pills)) return;
        var real = ss.filter(function (x) { return x.IndexNumber > 0; });
        var cnt = real.length || ss.length;
        if (cnt && !it.ChildCount) { it.ChildCount = cnt; meta.innerHTML = metaHtml(it) + ui.badgesHtml(tc.badges); }
        var timer = null, horiz = false;
        ss.forEach(function (s) {
          var p = el('div.season-pill.focusable', { data: { key: 'season-' + s.Id }, text: s.Name || (T("Temporada {0}", s.IndexNumber)) });
          p._season = s;
          p._activate = function () { clearTimeout(timer); loadSeason(s); };
          p._onKey = function (n) { horiz = n === 'Left' || n === 'Right'; return false; };
          p.addEventListener('navfocus', function () {
            clearTimeout(timer);
            var was = horiz; horiz = false;
            if (!was) {
              // chegando de cima/baixo: vai para a temporada que está aberta
              var act = pills.querySelector('.season-pill.active');
              if (act && act !== p) { P.nav.focus(act); return; }
              return;
            }
            timer = setTimeout(function () { loadSeason(s); }, 450);
          });
          pills.appendChild(p);
        });
        var want = params.seasonId && ss.filter(function (x) { return x.Id === params.seasonId; })[0];
        var go = function (s) { if (s) loadSeason(s, params.epId); };
        if (want) go(want);
        else primaryTargetSeason().then(function (sid) { go(ss.filter(function (x) { return x.Id === sid; })[0] || real[0] || ss[0]); });
      }).catch(function () { sec.remove(); });
      var primaryTargetSeason = function () {
        return new Promise(function (res) {
          var tries = 0;
          var iv = setInterval(function () {
            if (primary._ep || ++tries > 12) { clearInterval(iv); res(primary._ep ? primary._ep.SeasonId : null); }
          }, 150);
        });
      };
    }

    var cast = directors.concat(actors).slice(0, 24);
    if (cast.length) {
      var ct = el('div.jf-track');
      cast.forEach(function (p) { var pt = personTile(p); ct.appendChild(pt); pt._load(); });
      box.appendChild(el('section.jfd-sec', null, [el('h2', { text: T("Elenco e equipe") }), ct]));
    }

    var simSec = el('section.jfd-sec', null, [el('h2', { text: T("Títulos semelhantes") })]);
    var simTrack = el('div.jf-track');
    simSec.appendChild(simTrack);
    box.appendChild(simSec);
    similar(it.Id).then(function (items) {
      if (!items.length) { simSec.remove(); return; }
      items.forEach(function (x) { var t = tile(x, { titled: true, k: 'sim' }); simTrack.appendChild(t); t._load(); });
    }).catch(function () { simSec.remove(); });

    /* sobre */
    var about = el('div.jfd-about.focusable', { data: { key: 'd-about' } });
    about._onKey = function (n) { return n === 'Down' || n === 'Right'; };
    var ab = function (k, v, full) { if (!v) return null; var n = el('div.ab' + (full ? '.full' : ''), null, [el('span.k', { text: k }), el('span.v', { text: v })]); about.appendChild(n); return n; };
    ab(T("Lançamento"), it.PremiereDate ? dateLong(it.PremiereDate) : (it.ProductionYear ? String(it.ProductionYear) : ''));
    ab(isSeries ? T("Situação") : T("Duração"), isSeries ? (it.Status === 'Ended' ? T("Finalizada") : it.Status === 'Continuing' ? T("Em exibição") : '') : runtime(it.RunTimeTicks));
    var cls = brRating(it.OfficialRating);
    var usr = cls ? null : usRating(it.OfficialRating);
    var abc = ab(T("Classificação"), cls === 'L' ? T("Livre para todos os públicos") : cls ? T("Não recomendado para menores de {0} anos", cls) : usr ? T("{0} (EUA)", US_TEXT[usr.cls]) : cleanRating(it.OfficialRating));
    if (abc && (cls || usr)) abc.lastChild.innerHTML = ratingBadge(it.OfficialRating) + ' ' + esc(abc.lastChild.textContent);
    ab(T("Nota"), [it.CommunityRating ? T("{0} (público)", stars(it.CommunityRating)) : '', it.CriticRating ? T("🍅 {0}% (crítica)", it.CriticRating) : ''].filter(Boolean).join('   '));
    var abCountry = ab(T("País de origem"), countries.join(', ') || ' ');
    var abLang = ab(T("Idioma original"), ' ');
    ab(isSeries ? T("Emissora") : T("Estúdio"), (it.Studios || []).map(function (s) { return s.Name; }).join(', '));
    ab(T("Gêneros"), (it.Genres || []).map(genre).join(', '));
    if (directors.length) ab(T("Direção"), names(directors, 4));
    if (writers.length) ab(T("Roteiro"), names(writers, 4));
    if (actors.length) ab(T("Elenco"), names(actors, 14), true);
    if (tc.video) ab(T("Vídeo"), tc.video + (tc.size ? ' · ' + P.fmtSize(tc.size) : '') + (tc.bitrate ? T(" · {0} Mbps", (tc.bitrate / 1e6).toFixed(1).replace('.', P.dec)) : ''), true);
    if (tc.audio.length) ab(T("Áudio"), tc.audio.join(', '), true);
    if (tc.subs.length) ab(T("Legendas"), tc.subs.join(', '), true);
    if (ms) ab(T("Na TV"), tc.tv, true);
    if (tc.file) ab(T("Arquivo"), tc.file, true);
    box.appendChild(el('section.jfd-sec', null, [el('h2', { text: T("Sobre {0}", it.Name) }), about]));
    var hideIfEmpty = function (n) { if (n && !n.lastChild.textContent.trim()) n.style.display = 'none'; };

    /* idioma original e país: TMDB quando houver chave; sem ela, idioma da faixa de áudio */
    var setLang = function (txt, label) {
      sideLang.set(txt);
      if (label) sideLang.previousSibling.textContent = label + ': ';
      if (abLang) { abLang.lastChild.textContent = txt; abLang.firstChild.textContent = label || T("Idioma original"); abLang.style.display = txt ? '' : 'none'; }
    };
    var fallbackLang = function () {
      if (audioMain && audioMain.Language) setLang(lang(audioMain.Language), T("Idioma do áudio"));
      else setLang('', '');
      hideIfEmpty(abCountry);
    };
    var tmdbId = it.ProviderIds && (it.ProviderIds.Tmdb || it.ProviderIds.tmdb);
    if (P.tmdb.enabled() && tmdbId && P.tmdb.details) {
      setLang('', ''); hideIfEmpty(abCountry);
      P.tmdb.details(isSeries ? 'tv' : 'movie', tmdbId).then(function (m) {
        if (!m || !document.body.contains(about)) return fallbackLang();
        if (m.lang) setLang(lang(m.lang), T("Idioma original")); else fallbackLang();
        if (!countries.length && m.countries && m.countries.length) {
          var cs = m.countries.map(country).join(', ');
          sideCountry.set(cs);
          if (abCountry) { abCountry.lastChild.textContent = cs; abCountry.style.display = ''; }
        }
      });
    } else fallbackLang();

    autoFocus(primary);
  }

  function epRow(e, i, queue) {
    var r = el('div.jfe.focusable', { data: { key: 'ep-' + e.Id } });
    var th = el('div.jfe-th');
    var t = e.ImageTags && e.ImageTags.Primary;
    if (t) {
      var img = el('img', { alt: '' });
      img.onload = function () { img.classList.add('ok'); };
      img.onerror = function () { img.remove(); };
      img.src = iu(e.Id, 'Primary', t, 'fillWidth=400');
      th.appendChild(img);
    }
    th.appendChild(el('div.jfe-play', { html: P.icon('play') }));
    if (pct(e) > 0.01 && !played(e)) th.appendChild(el('div.jt-prog', null, el('div', { style: { width: (pct(e) * 100).toFixed(1) + '%' } })));
    if (played(e)) th.appendChild(el('div.jt-check', { html: P.icon('check') }));
    var info = [runtime(e.RunTimeTicks), e.PremiereDate ? dateLong(e.PremiereDate) : ''].filter(Boolean).join(' · ');
    r.appendChild(el('div.jfe-num', { text: e.IndexNumber != null ? String(e.IndexNumber) : '' }));
    r.appendChild(th);
    r.appendChild(el('div.jfe-tx', null, [
      el('div.jfe-h', null, [el('span', { text: e.Name || '' }), el('span', { text: info })]),
      el('div.jfe-ov', { text: e.Overview || '' })
    ]));
    r._activate = function () { P.player.open(queue, i); };
    r._onKey = function (n) { if (n === 'Play' || n === 'PlayPause') { P.player.open(queue, i); return true; } return false; };
    return r;
  }

  /* ---------------- Tela ---------------- */
  V.jellyfin = {
    title: 'Jellyfin',
    /* cartão usado na tela Início do Prisma */
    card: function (it, wide) {
      var jf = J();
      var pos = it.UserData && it.UserData.PlaybackPositionTicks, dur = it.RunTimeTicks;
      var sub = it.Type === 'Episode' ? epCode(it) + ' · ' + it.Name : (it.ProductionYear || '');
      return ui.card({
        key: 'jf-' + it.Id, wide: true, title: title(it), sub: String(sub || ''),
        image: wideImg(it) || jf.img(it, 'Primary', 300), color: 'linear-gradient(135deg,#3b0764,#0c4a6e)',
        progress: pos && dur ? pos / dur : 0,
        fn: function () { if (wide && J().isPlayable(it)) play(it); else open(it); }
      });
    },
    open: open,
    play: play,
    render: function (root, params) {
      params = params || {};
      if (!J().loggedIn()) return V.jellyfin.login(root);
      var mode = params.mode || 'browse';
      if (mode === 'detail') return renderDetail(root, params);
      if (mode === 'grid') return renderGrid(root, params);
      // compatibilidade com rotas antigas
      if (mode === 'series' || mode === 'season') return renderDetail(root, { id: mode === 'series' ? params.id : params.seriesId, seasonId: mode === 'season' ? params.id : null });
      if (mode === 'list') return renderGrid(root, { title: params.title, query: { ParentId: params.id, Recursive: false } });
      var tab = params.tab || P.store.get('jfTab', 'home');
      if (!TABS.some(function (t) { return t[0] === tab; })) tab = 'home';
      renderBrowse(root, tab);
    },
    login: function (root) {
      var last = P.store.get('jfLast', {});
      var box = el('div.login-box');
      box.appendChild(el('div.login-logo', { html: P.icon('server') }));
      box.appendChild(el('div.login-title', { text: T("Conectar ao Jellyfin") }));
      box.appendChild(el('div.login-sub', { text: T("Reprodução direta em 4K/HDR sem conversão. Áudio DTS/TrueHD é convertido pelo servidor automaticamente.") }));
      var fS = ui.input({ label: T("Servidor"), placeholder: '192.168.0.10:8096', value: last.server || '' });
      var fU = ui.input({ label: T("Usuário"), value: last.user || '' });
      var fP = ui.input({ label: T("Senha"), type: 'password' });
      [fS, fU, fP].forEach(function (f) { box.appendChild(f); });
      var go = function () {
        var s = fS.querySelector('input').value, u = fU.querySelector('input').value, p = fP.querySelector('input').value;
        if (!s || !u) return P.toast(T("Preencha servidor e usuário"));
        P.app.busy(true);
        J().login(s, u, p).then(function () { P.app.busy(false); P.toast('Conectado!'); P.app.refresh(); })
          .catch(function (e) { P.app.busy(false); P.ui.alert(T("Falha no login"), e.message); });
      };
      fP.querySelector('input')._submit = go;
      var b = el('div.btn.primary.focusable', { html: P.icon('next') + '<span>' + P.escapeHtml(T("Entrar")) + '</span>' }); b._activate = go;
      box.appendChild(el('div.form-actions', null, [b]));
      root.appendChild(box);
    }
  };
})();
