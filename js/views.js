/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Componentes de interface e telas */
(function () {
  'use strict';
  var S = P.settings;
  var el = P.el;

  /* =================== Componentes =================== */
  var ui = P.ui = {};
  var modals = [];

  ui.modal = function (content, onCancel) {
    var layer = document.getElementById('modal-layer');
    var wrap = el('div.modal-backdrop', null, el('div.modal', null, content));
    layer.appendChild(wrap);
    var m = { wrap: wrap, onCancel: onCancel };
    modals.push(m);
    P.nav.pushScope(wrap);
    m.close = function () {
      var i = modals.indexOf(m); if (i < 0) return;
      modals.splice(i, 1);
      P.nav.popScope(wrap);
      wrap.remove();
    };
    return m;
  };
  ui.topModal = function () { return modals[modals.length - 1] || null; };

  ui.confirm = function (title, msg, buttons, onCancel) {
    var m;
    var row = el('div.modal-actions');
    buttons.forEach(function (b, i) {
      var btn = el('div.btn.focusable' + (b.primary ? '.primary.autofocus' : '') + (b.danger ? '.danger' : ''), { text: b.label });
      btn._activate = function () { m.close(); if (b.fn) b.fn(); };
      row.appendChild(btn);
    });
    m = ui.modal([el('div.modal-title', { text: title }), msg ? el('div.modal-msg', { text: msg }) : null, row], function () { m.close(); if (onCancel) onCancel(); });
    return m;
  };
  ui.alert = function (title, msg, cb) { return ui.confirm(title, msg, [{ label: 'OK', primary: true, fn: cb }], cb); };

  function rowShell(o, valueNode, extraCls) {
    var r = el('div.opt-row.focusable' + (extraCls ? '.' + extraCls : ''), { data: { key: o.key || o.label } }, [
      el('div.opt-text', null, [el('div.opt-label', { text: o.label }), o.desc ? el('div.opt-desc', { text: o.desc }) : null]),
      el('div.opt-value', null, [el('span.arrow', { text: '‹' }), valueNode, el('span.arrow', { text: '›' })])
    ]);
    return r;
  }

  /* Linha de opções: ◀ ▶ alternam valores */
  ui.optionRow = function (o) {
    var val = el('span.val');
    var r = rowShell(o, val, o.swatch ? 'swatch-row' : '');
    var render = function () {
      var cur = o.get(), opt = o.options.filter(function (x) { return x.v === cur; })[0] || { label: String(cur) };
      val.innerHTML = '';
      if (o.swatch) val.appendChild(el('span.swatch', { style: { background: opt.v } }));
      val.appendChild(document.createTextNode(opt.label));
    };
    var step = function (d) {
      var i = o.options.map(function (x) { return x.v; }).indexOf(o.get());
      var n = o.options[(i + d + o.options.length) % o.options.length];
      o.set(n.v); render(); if (o.after) o.after(n.v);
    };
    r._onKey = function (name) {
      if (name === 'Left') { step(-1); return true; }
      if (name === 'Right') { step(1); return true; }
      return false;
    };
    r._activate = function () { step(1); };
    render();
    return r;
  };
  ui.toggleRow = function (o) {
    return ui.optionRow(Object.assign({}, o, { options: [{ v: true, label: T("Ligado") }, { v: false, label: T("Desligado") }] }));
  };
  ui.rangeRow = function (o) {
    var val = el('span.val');
    var r = rowShell(o, val, 'range-row');
    var bar = el('div.range-bar', null, el('div.range-fill'));
    r.querySelector('.opt-text').appendChild(bar);
    if (o.hint) r.querySelector('.opt-text').appendChild(el('div.opt-desc', { text: o.hint }));
    var render = function () {
      var v = o.get();
      val.textContent = o.fmt ? o.fmt(v) : String(v);
      bar.firstChild.style.width = ((v - o.min) / (o.max - o.min) * 100) + '%';
    };
    var acc = 0, lastTs = 0;
    r._onKey = function (name) {
      if (name !== 'Left' && name !== 'Right') return false;
      var now = Date.now(); acc = now - lastTs < 350 ? acc + 1 : 0; lastTs = now;
      var mult = o.accel && acc > 6 ? 5 : 1;
      var v = Math.max(o.min, Math.min(o.max, o.get() + (name === 'Left' ? -1 : 1) * o.step * mult));
      v = Math.round(v / o.step) * o.step;
      o.set(v); render(); if (o.after) o.after(v);
      return true;
    };
    r._activate = function () { if (o.reset !== undefined) { o.set(o.reset); render(); if (o.after) o.after(o.reset); } };
    render();
    return r;
  };
  ui.buttonRow = function (o) {
    var r = el('div.opt-row.focusable.button-row' + (o.danger ? '.danger' : ''), { data: { key: o.key || o.label } }, [
      el('div.opt-text', null, [el('div.opt-label', { text: o.label }), o.desc ? el('div.opt-desc', { text: o.desc }) : null]),
      el('div.opt-value', { html: P.icon(o.icon || 'next') })
    ]);
    r._activate = o.fn;
    return r;
  };

  var COLORS = [
    { v: '#FFFFFF', label: T("Branco") }, { v: '#FFF27A', label: T("Amarelo") }, { v: '#FFD54A', label: T("Âmbar") },
    { v: '#7CF0FF', label: T("Ciano") }, { v: '#9CFF8A', label: T("Verde") }, { v: '#FF9EDB', label: T("Rosa") },
    { v: '#D9D9D9', label: T("Cinza claro") }, { v: '#000000', label: T("Preto") }
  ];
  var DARK = [{ v: '#000000', label: T("Preto") }, { v: '#1A1A2E', label: T("Azul-noite") }, { v: '#3A2A00', label: T("Marrom") }, { v: '#202020', label: T("Grafite") }, { v: '#FFFFFF', label: T("Branco") }];

  function subRows(full) {
    var rows = [];
    var s = function (k) { return { get: function () { return S.get(k); }, set: function (v) { S.set(k, v); } }; };
    rows.push(ui.rangeRow(Object.assign({ key: 'subSize', label: T("Tamanho"), min: 24, max: 110, step: 2, fmt: function (v) { return T("{0} px", v); }, reset: 54 }, s('subSize'))));
    rows.push(ui.rangeRow(Object.assign({ key: 'subPosition', label: T("Altura na tela"), min: 0, max: 45, step: 1, fmt: function (v) { return v + '%'; }, reset: 7 }, s('subPosition'))));
    rows.push(ui.optionRow(Object.assign({ key: 'subColor', label: T("Cor do texto"), options: COLORS, swatch: true }, s('subColor'))));
    rows.push(ui.rangeRow(Object.assign({ key: 'subOutline', label: T("Contorno"), min: 0, max: 8, step: 0.5, fmt: function (v) { return v ? T("{0} px", String(v).replace('.', P.dec)) : T("Sem contorno"); } }, s('subOutline'))));
    rows.push(ui.rangeRow(Object.assign({ key: 'subBgOpacity', label: T("Fundo atrás do texto"), min: 0, max: 100, step: 5, fmt: function (v) { return v ? v + '%' : T("Sem fundo"); } }, s('subBgOpacity'))));
    if (full) {
      rows.push(ui.optionRow(Object.assign({ key: 'subFont', label: T("Fonte"), options: [
        { v: 'sans', label: T("Samsung Sans") }, { v: 'condensed', label: T("Condensada") }, { v: 'serif', label: T("Serifada") }, { v: 'rounded', label: T("Arredondada") }, { v: 'mono', label: T("Monoespaçada") }] }, s('subFont'))));
      rows.push(ui.toggleRow(Object.assign({ key: 'subBold', label: T("Negrito") }, s('subBold'))));
      rows.push(ui.optionRow(Object.assign({ key: 'subOutlineColor', label: T("Cor do contorno"), options: DARK, swatch: true }, s('subOutlineColor'))));
      rows.push(ui.rangeRow(Object.assign({ key: 'subShadow', label: T("Sombra projetada"), min: 0, max: 4, step: 1, fmt: function (v) { return [T("Nenhuma"), T("Leve"), T("Média"), T("Forte"), T("Máxima")][v]; } }, s('subShadow'))));
      rows.push(ui.optionRow(Object.assign({ key: 'subBgColor', label: T("Cor do fundo"), options: DARK, swatch: true }, s('subBgColor'))));
      rows.push(ui.rangeRow(Object.assign({ key: 'subLineHeight', label: T("Espaço entre linhas"), min: 100, max: 180, step: 5, fmt: function (v) { return v + '%'; } }, s('subLineHeight'))));
      rows.push(ui.rangeRow(Object.assign({ key: 'subMaxWidth', label: T("Largura máxima"), min: 40, max: 98, step: 2, fmt: function (v) { return T("{0}% da tela", v); } }, s('subMaxWidth'))));
      rows.push(ui.toggleRow(Object.assign({ key: 'subItalicTags', label: T("Respeitar itálico da legenda") }, s('subItalicTags'))));
      rows.push(ui.toggleRow(Object.assign({ key: 'subUppercase', label: T("Tudo em maiúsculas") }, s('subUppercase'))));
    }
    rows.push(ui.optionRow(Object.assign({ key: 'subEncoding', label: T("Codificação de arquivos"), desc: T("Use Windows-1252 se aparecerem caracteres estranhos (Ã§, Ã£)"), options: [
      { v: 'auto', label: T("Automática") }, { v: 'utf-8', label: 'UTF-8' }, { v: 'windows-1252', label: T("Windows-1252 (ANSI)") }, { v: 'iso-8859-1', label: 'ISO-8859-1' }, { v: 'utf-16le', label: 'UTF-16' }],
      after: function () { if (P.player.isActive()) P.player.subsReload(); } }, s('subEncoding'))));
    return rows;
  }
  ui.subtitleQuickRows = function (body) { subRows(false).forEach(function (r) { body.appendChild(r); }); };

  /* Guia de ajustes de imagem da TV (menus das TVs Samsung; os nomes variam um pouco por ano) */
  ui.imageGuide = function (videoWidth) {
    var sec = function (t, items) {
      return el('div.guide-sec', null, [el('div.guide-h', { text: t })].concat(items.map(function (i) {
        return el('div.guide-item', null, [el('div.gi-k', { text: i[0] }), el('div.gi-v', { text: i[1] })]);
      })));
    };
    var intro = videoWidth && videoWidth < P.tv.caps.maxWidth - 100
      ? T("Este vídeo tem {0} e está sendo ampliado para a tela ({1}) pelo processador da TV. O app não consegue processar a imagem (o vídeo vai direto para o hardware da TV), mas estes ajustes da própria TV melhoram bastante o resultado.", videoWidth >= 1900 ? '1080p' : T("{0} px de largura", videoWidth), P.tv.panel)
      : T("O vídeo é decodificado direto pelo hardware da TV, então a qualidade final depende dos ajustes de imagem dela. Abra: Configurações › Imagem › Configurações avançadas (os nomes podem variar um pouco conforme o firmware).");
    var body = el('div.guide-scroll.focusable', null, [
      el('div.modal-msg', { text: intro }),
      sec(T("Vídeos 1080p e 720p (SDR)"), [
        [T("Modo de imagem"), T("Filme (cores mais fiéis) ou Padrão (mais brilho). Evite \"Dinâmico\", que estoura as cores e exagera a nitidez.")],
        [T("Nitidez"), T("No modo Filme comece em 0 e suba para 3–6. Um pouco ajuda o 1080p a parecer mais definido; acima de ~8 aparecem halos nas bordas.")],
        [T("Clareza de imagem"), T("Personalizado: Redução de desfoque 0–3 e Redução de tremulação 0–3. Valores altos criam o \"efeito novela\" em filmes. LED Clear Motion desligado.")],
        [T("Redução de ruído"), T("Auto ou Baixo em arquivos muito comprimidos (blocos e chuvisco). Desligado em fontes boas (Blu-ray, remux), para não apagar detalhes.")],
        [T("Aprimorador de contraste"), T("Baixo. Alto escurece sombras e perde detalhes.")],
        [T("Modo HDR+"), T("Se existir no seu menu: dá ao conteúdo comum uma aparência parecida com HDR (mais brilho e cor). Fica menos fiel, mas muita gente prefere em animações e séries.")],
        [T("Tom de cor"), T("Quente 1 deixa as cores próximas do padrão de cinema. Use Padrão se achar amarelado.")],
        [T("Modo Jogo"), T("Desligado para vídeos: ele desliga o processamento de imagem.")]
      ]),
      sec(T("Vídeos 4K HDR / HDR10+"), [
        [T("Modo"), T("A TV entra no modo HDR sozinha (o aviso HDR/HDR10+ aparece no canto). Prefira o Modo de imagem Filme.")],
        [T("Mapeamento de tons"), T("Ativo (Mapeamento de tons HDR / Auto), se disponível. Ajuda em filmes masterizados com muito brilho.")],
        [T("Brilho"), T("Deixe no máximo no modo HDR e ajuste só o Contraste se precisar.")],
        [T("Economia de energia"), T("Em Geral › Solução Eco, desligue \"Otimização de brilho\" e \"Detecção de luz ambiente\", que escurecem a imagem.")]
      ]),
      sec(T("O que o Prisma já faz"), [
        [T("Sem reconversão"), T("Arquivos tocam direto (sem recompressão); no Jellyfin só o áudio DTS/TrueHD é convertido.")],
        [T("Melhor versão"), T("No Jellyfin, quando há 4K e 1080p, escolhe a de maior resolução (dá para trocar em Tela e imagem).")],
        [T("Streams"), T("HLS/DASH começam já na maior qualidade, em vez de subir aos poucos.")],
        [T("Proporção"), T("Use \"Automático\" ou \"Letterbox\"; \"Tamanho original\" mostra 1080p pequeno no centro da tela 4K.")]
      ])
    ]);
    body._onKey = function (n) {
      if (n === 'Down') { body.scrollTop += 140; return true; }
      if (n === 'Up') { if (body.scrollTop <= 0) return false; body.scrollTop -= 140; return true; }
      return false;
    };
    var m;
    var ok = el('div.btn.primary.focusable', { text: T("Fechar") }); ok._activate = function () { m.close(); };
    m = ui.modal([el('div.modal-title', { text: T("Ajustes de imagem da TV") }), body, el('div.modal-actions', null, [ok])], function () { m.close(); });
    m.wrap.querySelector('.modal').classList.add('guide');
    P.nav.focus(body);
    return m;
  };

  /* Escolha do idioma da interface (reinicia o app para aplicar) */
  ui.languagePicker = function () {
    var m;
    var box = el('div.lang-grid');
    var auto = el('div.btn.focusable.lang-opt' + (P.i18n.isAuto() ? '.autofocus.current' : ''), { text: T("Igual ao da TV") });
    auto._activate = function () { m.close(); try { localStorage.removeItem('prisma.uiLang'); } catch (e) { } location.reload(); };
    box.appendChild(auto);
    P.i18n.languages.forEach(function (l) {
      var cur = !P.i18n.isAuto() && l.code === P.i18n.code;
      var b = el('div.btn.focusable.lang-opt' + (cur ? '.autofocus.current' : ''), { text: l.name, dir: l.rtl ? 'rtl' : 'ltr', lang: l.code });
      b._activate = function () { m.close(); P.i18n.set(l.code); };
      box.appendChild(b);
    });
    m = ui.modal([el('div.modal-title', { text: T("Idioma do app") + '  ·  Language' }), el('div.modal-msg', { text: T("O app reinicia para trocar o idioma.") }), box], function () { m.close(); });
    return m;
  };

  /* Abre um endereço no navegador da TV (nem todo modelo permite: aí fica o QR code) */
  P.openUrl = function (url) {
    try {
      var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', url, null, null, null);
      tizen.application.launchAppControl(ctl, null, function () { }, function () { P.toast(T("Aponte a câmera do celular para o QR code"), 4000); });
    } catch (e) {
      if (!P.isTizen) window.open(url, '_blank'); else P.toast(T("Aponte a câmera do celular para o QR code"), 4000);
    }
  };

  /* Seção Doação: mensagem do autor, Ko-fi, Pix e repositório, com QR codes para o celular */
  ui.donateBlock = function () {
    var L = P.links;
    var tile = function (cls, img, title, line, sub, fn) {
      var t = el('div.donate-tile.focusable.' + cls, { data: { key: 'donate-' + cls } }, [
        el('img.donate-qr', { src: img, alt: '' }),
        el('div.donate-t', { text: title }),
        el('div.donate-l', { text: line, dir: 'ltr' }),
        sub ? el('div.donate-s', { text: sub }) : null
      ]);
      t._activate = fn;
      return t;
    };
    var pixModal = function () {
      var m = ui.modal([
        el('div.modal-title', { text: T("Pix") }),
        el('img.donate-qr-big', { src: 'img/qr-pix.png', alt: '' }),
        el('div.modal-msg', { text: T("Chave aleatória") }),
        el('div.donate-code', { text: L.pixKey, dir: 'ltr' }),
        el('div.modal-msg', { text: T("Pix copia e cola") }),
        el('div.donate-code.small', { text: L.pixCode, dir: 'ltr' }),
        el('div.modal-actions', null, [(function () { var b = el('div.btn.focusable.primary.autofocus', { text: 'OK' }); b._activate = function () { m.close(); }; return b; })()])
      ], function () { m.close(); });
    };
    return el('div.donate', null, [
      el('div.donate-msg', null, [
        el('div.donate-quote', { text: T("Eu criei este projeto para mim e, após usá-lo, decidi compartilhá-lo com os outros. Obrigado por usá-lo.") }),
        el('div.donate-sign', { text: '— PernambucoPirate' })
      ]),
      el('div.donate-tiles', null, [
        tile('kofi', 'img/qr-kofi.png', 'Ko-fi', L.kofi.replace(/^https:\/\//, ''), T("Doação em qualquer moeda"), function () { P.openUrl(L.kofi); }),
        tile('pix', 'img/qr-pix.png', 'Pix', L.pixKey, T("Brasil · chave aleatória"), pixModal),
        tile('github', 'img/qr-github.png', 'GitHub', L.repo.replace(/^https:\/\//, ''), T("Código-fonte, novidades e relatos de erros"), function () { P.openUrl(L.repo); })
      ]),
      el('div.donate-about', { text: T("Prisma Player {0} · software livre sob a licença {1}. Sem anúncios e sem coleta de dados.", 'v' + P.version, 'GNU GPL v3') })
    ]);
  };

  ui.input = function (o) {
    var inp = el('input.text-input.focusable', { type: o.type || 'text', placeholder: o.placeholder || '', value: o.value || '', autocomplete: 'off', spellcheck: 'false' });
    inp._submit = o.submit;
    return el('label.field', null, [el('div.field-label', { text: o.label }), inp]);
  };

  ui.card = function (o) {
    var c = el('div.card.focusable' + (o.wide ? '.wide' : '') + (o.cls ? '.' + o.cls : ''), { data: { key: o.key || o.title } });
    var art = el('div.card-art', o.color ? { style: { background: o.color } } : null);
    if (o.image) {
      var img = el('img', { src: o.image, alt: '' });
      img.onerror = function () { img.remove(); art.classList.add('noimg'); };
      art.appendChild(img);
    } else {
      art.classList.add('noimg');
    }
    if (o.icon) art.appendChild(el('div.card-icon', { html: P.icon(o.icon) }));
    if (o.progress) art.appendChild(el('div.card-progress', null, el('div', { style: { width: Math.min(100, o.progress * 100) + '%' } })));
    if (o.badge) art.appendChild(el('div.card-badge', { text: o.badge }));
    c.appendChild(art);
    c.appendChild(el('div.card-title', { text: o.title }));
    if (o.sub) c.appendChild(el('div.card-sub', { text: o.sub }));
    c._activate = o.fn;
    if (o.onKey) c._onKey = o.onKey;
    return c;
  };

  ui.row = function (title, cards, opts) {
    opts = opts || {};
    var track = el('div.row-track' + (opts.wrap ? '.wrap' : '') + (opts.cls ? '.' + opts.cls : ''));
    cards.forEach(function (c) { track.appendChild(c); });
    return el('section.row', null, [title ? el('h2.row-title', { html: title }) : null, track]);
  };

  ui.listItem = function (o) {
    var it = el('div.list-item.focusable' + (o.cls ? '.' + o.cls : ''), { data: { key: o.key || o.title } }, [
      el('div.li-icon', { html: P.icon(o.icon || 'film') }),
      el('div.li-text', null, [el('div.li-title', { text: o.title }), o.sub ? el('div.li-sub', { text: o.sub }) : null]),
      o.badges ? el('div.li-badges', { html: badgesHtml(o.badges) }) : null,
      o.meta ? el('div.li-meta', { text: o.meta }) : null
    ]);
    it._activate = o.fn;
    if (o.onKey) it._onKey = o.onKey;
    return it;
  };

  function badgesHtml(list) {
    return (list || []).filter(Boolean).map(function (b) { return '<span class="badge' + (b.charAt(0) === '⚠' ? ' warn' : '') + '">' + P.escapeHtml(b) + '</span>'; }).join('');
  }
  ui.badgesHtml = badgesHtml;
  /* atualiza o aviso de codec de um item já desenhado (lista ou pôster) */
  ui.setCompat = function (node, c) {
    if (!node || !document.body.contains(node)) return;
    var b = P.compat.badge(c);
    var lb = node.querySelector('.li-badges');
    if (lb) {
      var old = lb.querySelector('.badge.warn'); if (old) old.remove();
      if (b) lb.insertAdjacentHTML('afterbegin', badgesHtml([b]));
    } else {
      var art = node.querySelector('.card-art');
      var w = art && art.querySelector('.card-warn'); if (w) w.remove();
      if (b && art) art.appendChild(el('div.card-warn', { text: b }));
    }
    node._compat = c;
  };
  /* atualiza a duração de um item já desenhado (lista ou pôster) */
  ui.setDuration = function (node, ms) {
    if (!node || !ms || !document.body.contains(node)) return;
    node._dur = ms;
    if (node._updateDur) node._updateDur(ms);
  };

  ui.empty = function (icon, title, msg) {
    return el('div.empty', null, [el('div.empty-icon', { html: P.icon(icon) }), el('div.empty-title', { text: title }), msg ? el('div.empty-msg', { text: msg }) : null]);
  };
  ui.loading = function (msg) { return el('div.loading', null, [el('div.spinner'), el('div', { text: msg || 'Carregando…' })]); };

  ui.legend = function (items) {
    return el('div.key-legend', null, items.map(function (i) { return el('span.kl', null, [el('span.kdot.' + i[0]), i[1]]); }));
  };

  function playQueue(res) { P.player.open(res.queue, res.index); }

  function posterMode() { return S.get('folderView') === 'posters' && P.tmdb.enabled(); }
  function viewToggle() {
    if (!P.tmdb.enabled()) return null;
    var b = el('div.btn.small.focusable', { html: P.icon(posterMode() ? 'list' : 'grid') + '<span>' + (posterMode() ? T("Lista") : T("Pôsteres")) + '</span>' });
    b._activate = function () { S.set('folderView', posterMode() ? 'list' : 'posters'); P.app.refresh(); };
    return b;
  }
  function fileBadges(name, extra) {
    var b = [];
    if (/2160p|4k|uhd/i.test(name)) b.push('4K'); else if (/1080p/i.test(name)) b.push('1080p'); else if (/720p/i.test(name)) b.push('720p');
    if (/hdr10\+|hdr10plus/i.test(name)) b.push('HDR10+'); else if (/hdr/i.test(name)) b.push('HDR');
    if (/\bdv\b|dolby.?vision|dovi/i.test(name)) b.push('DV');
    if (/hevc|x265|h\.?265/i.test(name)) b.push('HEVC'); else if (/\bav1\b/i.test(name)) b.push('AV1');
    return b.concat(extra || []);
  }
  function setCardImage(card, src) {
    if (!src) return;
    var art = card.querySelector('.card-art');
    var old = art.querySelector('img'); if (old) old.remove();
    var img = el('img', { src: src, alt: '' });
    img.onerror = function () { img.remove(); art.classList.add('noimg'); };
    art.insertBefore(img, art.firstChild);
    art.classList.remove('noimg');
    var ic = art.querySelector('.card-icon'); if (ic) ic.remove();
  }

  /* dirs: [{key,title,fn}]  files: [{key,name,size,dur,extraBadges,fn,hist}] */
  function posterBrowser(root, dirs, files) {
    var bg = el('div.mh-bg'), title = el('div.mh-title'), line = el('div.mh-line'), ov = el('div.mh-overview'), fl = el('div.mh-file');
    var hero = el('div.media-hero', null, [bg, el('div.mh-body', null, [title, line, ov, fl])]);
    root.appendChild(hero);
    var outer = root;
    root = el('div.poster-scroll');
    outer.appendChild(root);
    var current = null;
    var durFor = function (f, meta) {
      return (f.node && f.node._dur) || f.dur || (f.hist && f.hist.dur) || (meta && meta.runtime ? meta.runtime * 60000 : 0) || 0;
    };
    var cardSubText = function (f, meta) {
      var dStr = P.fmtDuration(durFor(f, meta));
      if (meta && meta.season) return [P.epCode(meta.season, meta.episode) + (meta.epTitle ? ' · ' + meta.epTitle : ''), dStr].filter(Boolean).join(' · ');
      if (meta) return [meta.year, dStr, fileBadges(f.name)[0]].filter(Boolean).join(' · ');
      return [dStr, fileBadges(f.name)[0] || P.fmtSize(f.size)].filter(Boolean).join(' · ');
    };
    var setHero = function (f, meta) {
      current = f;
      title.textContent = meta ? meta.title + (meta.season ? '' : (meta.year ? ' (' + meta.year + ')' : '')) : P.prettyName(f.name);
      var parts = [];
      if (meta && meta.season) parts.push(P.epCode(meta.season, meta.episode) + (meta.epTitle ? ' · ' + meta.epTitle : ''));
      if (meta && meta.rating) parts.push('★ ' + String(meta.rating).replace('.', P.dec));
      var dStr = P.fmtDuration(durFor(f, meta));
      if (dStr) parts.push(dStr);
      if (f.size) parts.push(P.fmtSize(f.size));
      if (f.hist && f.hist.pos && !f.hist.done) parts.push(T("{0}% visto", Math.round(f.hist.pos / f.hist.dur * 100)));
      else if (f.hist && f.hist.done) parts.push(T("✓ visto"));
      line.innerHTML = parts.map(P.escapeHtml).join('<span class="dot">·</span>') + ' ' + badgesHtml(fileBadges(f.name, f.extraBadges));
      if (meta && meta.id && P.tmdb.cert && P.ratingBadge) {
        P.tmdb.cert(meta.type, meta.id).then(function (c) {
          if (c && current === f && document.body.contains(line) && !line.querySelector('.usb-cind')) {
            line.insertAdjacentHTML('afterbegin', P.ratingBadge(c).replace('class="', 'class="usb-cind ') + ' ');
          }
        });
      }
      var cc = f.node && f.node._compat;
      fl.textContent = cc && cc.level !== 'ok' && cc.issues.length ? '⚠ ' + cc.issues[0] : f.name;
      fl.classList.toggle('warn', !!(cc && (cc.level === 'block' || cc.level === 'warn')));
      var ms = P.sources.usb && P.sources.usb.mp4Status && P.sources.usb.mp4Status(f.key);
      if (ms && ms.diag && (ms.state === 'error' || ms.state === 'none')) { fl.textContent = T("Legenda: {0}", ms.diag); fl.classList.add('warn'); }
      ov.textContent = meta ? ((meta.season && meta.epOverview) || meta.overview || '') : '';
      var bd = meta && (meta.still && meta.season ? P.tmdb.img(meta.still, 'w1280') : P.tmdb.img(meta.backdrop, 'w1280'));
      bg.style.backgroundImage = bd ? 'url("' + bd + '")' : 'none';
      hero.classList.toggle('noimg', !bd);
    };
    if (dirs.length) {
      root.appendChild(ui.row(T("Pastas"), dirs.map(function (d) {
        return ui.card({ key: d.key, title: d.title, icon: 'folder', color: hueFor(d.title), cls: 'folder', fn: d.fn });
      }), { wrap: true }));
    }
    var eps = files.filter(function (f) { return P.tmdb.parse(f.name).season; });
    var movies = files.filter(function (f) { return !P.tmdb.parse(f.name).season; });
    var mk = function (f, wide) {
      var c = ui.card({
        key: f.key, title: P.prettyName(f.name), sub: cardSubText(f, null),
        icon: 'film', color: hueFor(f.name), cls: wide ? '' : 'poster', wide: wide,
        progress: f.hist && f.hist.pos && !f.hist.done ? f.hist.pos / f.hist.dur : 0, badge: f.hist && f.hist.done ? '✓' : '', fn: f.fn, onKey: f.onKey
      });
      f.node = c;
      c._dur = f.dur || 0;
      c._updateDur = function (ms) {
        c._dur = ms;
        var sb = c.querySelector('.card-sub');
        if (sb) sb.textContent = cardSubText(f, c._meta);
        if (current === f) setHero(f, c._meta);
      };
      if (f.compat) ui.setCompat(c, f.compat);
      c.addEventListener('navfocus', function () { setHero(f, c._meta); });
      if (f.warm) f.warm(c);
      if (f.register) f.register(c);
      P.tmdb.lookup(f.name).then(function (m) {
        if (!m || !document.body.contains(c)) return;
        c._meta = m;
        if (wide) setCardImage(c, P.tmdb.img(m.still || m.backdrop, 'w500') || P.tmdb.img(m.poster));
        else setCardImage(c, P.tmdb.img(m.poster, 'w342'));
        c.querySelector('.card-title').textContent = m.title;
        c.querySelector('.card-sub').textContent = cardSubText(f, m);
        if (current === f) setHero(f, m);
        if (!durFor(f, m) && m.id && P.tmdb.details) {
          P.tmdb.details(m.type, m.id).then(function (det) {
            if (!det || !det.runtime || !document.body.contains(c)) return;
            m.runtime = det.runtime;
            if (!c._dur) {
              c.querySelector('.card-sub').textContent = cardSubText(f, m);
              if (current === f) setHero(f, m);
            }
          });
        }
      });
      return c;
    };
    if (movies.length) root.appendChild(ui.row(eps.length ? T("Filmes e vídeos") : '', movies.map(function (f) { return mk(f, false); }), { wrap: true }));
    if (eps.length) root.appendChild(ui.row(T("Episódios"), eps.map(function (f) { return mk(f, true); }), { wrap: true, cls: 'wide-grid' }));
    if (files[0]) setHero(files[0], null);
  }
  /* Barra "Preparando legenda" nos MP4 do pendrive (extração em segundo plano) */
  function mp4Prog(host, e) {
    var usb = P.sources.usb;
    if (!host || !P.mp4 || !P.mp4.isMp4(e.name) || !usb.onMp4Status) return;
    var box = null, hideT = null;
    var show = function (o) {
      if (!document.body.contains(host) && box) return false;
      clearTimeout(hideT);
      if (!o) { if (box) { box.remove(); box = null; } return; }
      if (!box) { box = el('div.subprog', null, [el('div.sp-t'), el('div.sp-bar', null, el('div')), el('div.sp-d')]); host.appendChild(box); }
      var t = box.firstChild, bar = box.childNodes[1].firstChild;
      box.lastChild.textContent = o.diag || '';
      box.className = 'subprog ' + o.state;
      if (o.state === 'queue') { t.textContent = T("Legenda: na fila{0}", o.p ? ' (' + Math.round(o.p * 100) + '%)' : ''); bar.style.width = Math.round((o.p || 0) * 100) + '%'; }
      else if (o.state === 'run') { t.textContent = (o.walking ? T("Lendo o arquivo · ") : T("Preparando legenda · ")) + Math.round(o.p * 100) + '%'; bar.style.width = Math.round(o.p * 100) + '%'; }
      else if (o.state === 'none' || o.state === 'error') {
        t.textContent = o.state === 'none' ? T("Sem legenda de texto embutida") : T("Erro ao ler a legenda embutida");
        bar.style.width = '0';
      }
      else if (o.state === 'done') {
        t.textContent = T("✓ Legenda pronta"); bar.style.width = '100%';
        hideT = setTimeout(function () { if (box) { box.remove(); box = null; } }, 6000);
      }
    };
    show(usb.mp4Status(e.path));
    usb.onMp4Status(function (path, o) {
      if (!document.body.contains(host)) return false;
      if (path === e.path) show(o);
    });
  }

  function hueFor(str) { var h = 0; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return 'linear-gradient(135deg, hsl(' + h + ',55%,32%), hsl(' + ((h + 50) % 360) + ',60%,18%))'; }

  /* Medidor de espaço: rosca + barra (nesta pasta / outros arquivos / livre) */
  ui.storageMeter = function (info, opts) {
    opts = opts || {};
    if (!info.capacityKnown) {
      var b2 = el('div.storage-meter.free-only' + (opts.compact ? '.compact' : ''));
      b2.innerHTML = T("<div class=\"free-icon\">{0}</div><div class=\"meter-info\"><div class=\"meter-title\">{1}<b>{2}</b> livres</div><div class=\"meter-legend\">{3}<span class=\"ml\">A TV não informou o tamanho total deste dispositivo</span></div></div>", P.icon('usb'), opts.title ? P.escapeHtml(opts.title) + ' · ' : '', P.fmtSize(info.available), opts.folderBytes ? T("<span class=\"ml\"><i class=\"here\"></i>Vídeos desta pasta · {0}</span>", P.fmtSize(opts.folderBytes)) : '');
      return b2;
    }
    var cap = info.capacity || 0, free = Math.max(0, info.available || 0), used = Math.max(0, cap - free);
    var pct = cap ? used / cap : 0;
    var here = Math.min(used, opts.folderBytes || 0);
    var level = pct > 0.95 ? 'crit' : pct > 0.85 ? 'high' : 'ok';
    var R = 52, C = 2 * Math.PI * R;
    var svg = '<svg viewBox="0 0 128 128" class="meter-ring ' + level + '">' +
      '<defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>' +
      '<circle cx="64" cy="64" r="' + R + '" class="ring-bg"/>' +
      '<circle cx="64" cy="64" r="' + R + '" class="ring-fg" stroke-dasharray="' + (C * pct).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 64 64)"/>' +
      '<text x="64" y="62" class="ring-pct">' + Math.round(pct * 100) + '%</text><text x="64" y="84" class="ring-sub">' + P.escapeHtml(T("ocupado")) + '</text></svg>';
    var seg = function (cls, v) { return v > 0 && cap ? '<div class="mb-seg ' + cls + '" style="width:' + (v / cap * 100).toFixed(2) + '%"></div>' : ''; };
    var bar = '<div class="meter-bar">' + seg('here', here) + seg('other ' + level, used - here) + '</div>';
    var legend = [
      opts.folderBytes ? T("<span class=\"ml\"><i class=\"here\"></i>Vídeos desta pasta · {0}</span>", P.fmtSize(here)) : '',
      '<span class="ml"><i class="other ' + level + '"></i>' + (opts.folderBytes ? T("Outros arquivos") : T("Ocupado")) + ' · ' + P.fmtSize(used - here) + '</span>',
      '<span class="ml"><i class="free"></i>' + P.escapeHtml(T("Livre")) + ' · ' + P.fmtSize(free) + '</span>'
    ].join('');
    var box = el('div.storage-meter' + (opts.compact ? '.compact' : ''));
    box.innerHTML = T("{0}<div class=\"meter-info\"><div class=\"meter-title\">{1}<b>{2}</b> livres de {3}</div>{4}<div class=\"meter-legend\">{5}</div>{6}</div>", svg, opts.title ? P.escapeHtml(opts.title) + ' · ' : '', P.fmtSize(free), P.fmtSize(cap), bar, legend, level !== 'ok' ? T("<div class=\"meter-warn\">{0} Exclua vídeos já vistos com o botão amarelo.</div>", level === 'crit' ? T("Pendrive quase cheio.") : T("Pouco espaço livre.")) : '');
    return box;
  };

  /* Excluir vídeo do pendrive (botão amarelo) */
  ui.confirmDelete = function (e, entries) {
    var usb = P.sources.usb;
    var base = P.stripExt(e.name).toLowerCase();
    var subs = entries.filter(function (x) { return !x.isDir && usb.kind(x.name) === 'sub' && P.stripExt(x.name).toLowerCase().indexOf(base) === 0; });
    var del = function (list) {
      P.app.busy(true);
      var total = 0, fail = null;
      list.reduce(function (p, f) {
        return p.then(function () { return usb.deleteFile(f).then(function () { total += f.size || 0; }).catch(function (err) { fail = fail || err; }); });
      }, Promise.resolve()).then(function () {
        P.app.busy(false);
        if (fail && !total) P.ui.alert(T("Não foi possível excluir"), T("{0}\n\nConfira se o pendrive não está protegido contra gravação.", fail.message || String(fail)));
        else P.toast(T("Excluído · {0} liberados", P.fmtSize(total)));
        P.app.refresh();
      });
    };
    var buttons = [{ label: T("Cancelar"), primary: true }, { label: T("Excluir vídeo"), danger: true, fn: function () { del([e]); } }];
    if (subs.length) buttons.push({ label: T("Excluir vídeo e {0}", subs.length === 1 ? 'legenda' : T("{0} legendas", subs.length)), danger: true, fn: function () { del([e].concat(subs)); } });
    ui.confirm(T("Excluir do pendrive?"), T("{0}\n{1} · não dá para desfazer.", e.name, P.fmtSize(e.size)), buttons);
  };

  /* =================== Telas =================== */
  var V = P.views = {};

  /* ---------- Início ---------- */
  V.home = {
    title: T("Início"),
    render: function (root) {
      var h = new Date().getHours();
      root.appendChild(el('div.hero', null, [
        el('div.hero-hello', { text: (function () {
          var g = h < 5 ? T("Boa madrugada") : h < 12 ? T("Bom dia") : h < 18 ? T("Boa tarde") : T("Boa noite");
          var n = String(S.get('userName') || '').trim();
          return n ? T("{0}, {1}", g, n) : g;
        })() }),
        el('div.hero-sub', { text: T("O que vamos assistir?") }),
        el('div.hero-caps', { html: [P.tv.eightK ? '8K' : P.tv.uhd ? T("4K UHD") : 'Full HD', P.tv.caps.hdr10plus ? 'HDR10+' : P.tv.hdr ? 'HDR10' : '', T("HEVC (H.265)"), T("AVC (H.264)"),
          P.tv.caps.av1 ? 'AV1' : '', P.tv.caps.vp9 ? 'VP9' : '', T("Dolby Digital+"), P.tv.caps.dts ? 'DTS' : '', 'MP4', 'MKV', T("Legendas personalizáveis")].filter(Boolean).map(function (c) { return '<span class="cap">' + c + '</span>'; }).join('') })
      ]));

      var hist = P.history.list();
      if (hist.length) {
        root.appendChild(ui.row(T("Continuar assistindo"), hist.map(function (hh) {
          return ui.card({
            key: 'h-' + hh.id, wide: true, title: hh.title, sub: T("{0}faltam {1}", hh.subtitle ? hh.subtitle + ' · ' : '', P.fmtTime(hh.dur - hh.pos)),
            image: hh.poster, color: hueFor(hh.title), icon: hh.poster ? null : 'resume', progress: hh.pos / hh.dur,
            fn: function () {
              var src = hh.ref && P.sources[hh.ref.source];
              if (!src) return P.toast(T("Origem indisponível"));
              P.app.busy(true);
              src.restore(hh.ref).then(function (r) { P.app.busy(false); playQueue(r); })
                .catch(function (e) { P.app.busy(false); P.ui.alert(T("Não foi possível abrir"), e.message || String(e)); });
            },
            onKey: function (n) {
              if (n === 'Yellow') { P.history.remove(hh.id); P.toast(T("Removido de \"Continuar assistindo\"")); P.app.refresh(); return true; }
              return false;
            }
          });
        }), { wrap: true, cls: 'home-grid' }));
      }

      var srcRow = ui.row(T("Fontes"), [], { wrap: true, cls: 'home-grid' });
      var track = srcRow.querySelector('.row-track');
      root.appendChild(srcRow);
      var usbCard = ui.card({ key: 'src-usb', title: T("Dispositivos USB"), sub: 'Procurando…', icon: 'usb', color: 'linear-gradient(135deg,#1d4ed8,#0f172a)', fn: function () { P.app.go('usb'); } });
      track.appendChild(usbCard);
      P.sources.usb.listStorages().then(function (st) {
        if (!document.body.contains(usbCard)) return;
        if (!st.length) { usbCard.querySelector('.card-title').textContent = T("Nenhum USB"); usbCard.querySelector('.card-sub').textContent = T("Conecte um pendrive ou HD"); return; }
        /* um cartão por dispositivo conectado */
        var cards = st.map(function (s, i) {
          var c = i === 0 ? usbCard : ui.card({ key: 'src-usb-' + s.label, title: s.name, sub: T("Armazenamento USB"), icon: 'usb', color: 'linear-gradient(135deg,#1d4ed8,#0f172a)', fn: function () { } });
          if (i === 0) c.dataset.key = 'src-usb-' + s.label;
          if (i > 0) track.insertBefore(c, cards_[i - 1].nextSibling);
          cards_[i] = c;
          c.querySelector('.card-title').textContent = s.name;
          c.querySelector('.card-sub').textContent = T("Armazenamento USB");
          c._activate = function () { P.app.go('usb', { dir: s.label, name: s.name }); };
          return c;
        });
        P.sources.usb.storageInfo().then(function (inf) {
          cards.forEach(function (c, i) {
            var u = P.sources.usb.pickStorage(inf, i, st.length);
            if (!u || !(u.capacityKnown || u.availableKnown)) return;
            var sb = c.querySelector('.card-sub');
            if (!u.capacityKnown) { sb.textContent = T("{0} livres", P.fmtSize(u.available)); return; }
            var pct = (u.capacity - u.available) / u.capacity;
            sb.textContent = T("{0} livres de {1}", P.fmtSize(u.available), P.fmtSize(u.capacity));
            c.querySelector('.card-art').appendChild(el('div.card-meter' + (pct > 0.9 ? '.high' : ''), null, el('div', { style: { width: Math.round(pct * 100) + '%' } })));
          });
        });
      });
      var cards_ = [];
      track.appendChild(ui.card({ key: 'src-url', title: T("Endereço de rede"), sub: T("URL, HLS, DASH, M3U"), icon: 'link', color: 'linear-gradient(135deg,#7c3aed,#1e1b4b)', fn: function () { P.app.go('net'); } }));
      track.appendChild(ui.card({ key: 'src-http', title: T("Pasta na rede"), sub: T("Índice HTTP do servidor"), icon: 'folder', color: 'linear-gradient(135deg,#0d9488,#042f2e)', fn: function () { P.app.go('net', { focus: 'dir' }); } }));
      track.appendChild(ui.card({ key: 'src-jf', title: 'Jellyfin', sub: P.sources.jellyfin.loggedIn() ? P.sources.jellyfin.session().serverName : T("Conectar servidor"), icon: 'server', color: 'linear-gradient(135deg,#a855f7,#0369a1)', fn: function () { P.app.go('jellyfin'); } }));

      if (P.sources.jellyfin.loggedIn()) {
        var jfRow = ui.row(T("Jellyfin · continuar"), [], { wrap: true, cls: 'home-grid' });
        var jt = jfRow.querySelector('.row-track');
        root.appendChild(jfRow);
        P.sources.jellyfin.resume().then(function (items) {
          if (!items.length) { jfRow.remove(); return; }
          items.forEach(function (it) { jt.appendChild(V.jellyfin.card(it, true)); });
        }).catch(function () { jfRow.remove(); });
      }
      root.appendChild(ui.legend([['yellow', T("Remover do histórico")], ['blue', T("Configurações")]]));
    },
    key: function (n) { if (n === 'Blue') { P.app.go('settings'); return true; } return false; }
  };

  /* ---------- USB ---------- */
  V.usb = {
    title: 'USB',
    render: function (root, params) {
      var usb = P.sources.usb;
      if (!params || !params.dir) {
        root.appendChild(ui.loading(T("Procurando dispositivos…")));
        usb.listStorages().then(function (st) {
          root.innerHTML = '';
          if (!st.length) { root.appendChild(ui.empty('usb', T("Nenhum dispositivo USB"), T("Conecte um pendrive ou HD externo na TV. Ele aparece aqui automaticamente."))); P.nav.refresh(); return; }
          root.appendChild(el('h2.row-title', { text: T("Dispositivos") }));
          var wrap = el('div.storage-list');
          root.appendChild(wrap);
          st.forEach(function (s, i) {
            var item = el('div.storage-item.focusable', { data: { key: s.label } }, [el('div.si-head', { html: P.icon('usb') + '<span>' + P.escapeHtml(s.name) + '</span>' })]);
            item._activate = function () { P.app.go('usb', { dir: s.label, name: s.name }); };
            wrap.appendChild(item);
            usb.storageInfo().then(function (inf) { var u = usb.pickStorage(inf, i, st.length); if (u && (u.capacityKnown || u.availableKnown)) item.appendChild(ui.storageMeter(u)); });
          });
          P.nav.refresh();
        });
        return;
      }
      var sort = S.get('usbSort');
      var head = el('div.toolbar', null, [
        el('div.path', { text: params.dir.replace(/^[^\/]+/, params.name || '').split('/').join('  ›  ') }),
        (function () {
          var b = el('div.btn.small.focusable', { html: P.icon('sort') + '<span>' + { name: T("Nome"), date: T("Data"), size: T("Tamanho") }[sort] + '</span>' });
          b._activate = function () { var o = ['name', 'date', 'size']; S.set('usbSort', o[(o.indexOf(sort) + 1) % 3]); P.app.refresh(); };
          return b;
        })(),
        viewToggle()
      ]);
      root.appendChild(head);
      var list = el('div.list');
      root.appendChild(list);

      var nodes = {};
      var onFileInfo = function (e, c, dur) {
        var n = nodes[e.path];
        if (!n) return;
        if (c) ui.setCompat(n, c);
        if (dur) ui.setDuration(n, dur);
      };
      var warmLater = function (node, e) {
        node.addEventListener('navfocus', function () {
          setTimeout(function () { if (P.nav.current() === node) usb.warm(e, onFileInfo); }, 600);
        });
      };
      var render = function (entries) {
        list.innerHTML = '';
        nodes = {};
        var alive = list;
        usb.analyze(entries, onFileInfo, function () { return document.body.contains(alive); });
        usb.prefetchMp4Subs(entries);
        entries = usb.sortEntries(entries, sort);
        var shown = entries.filter(function (e) { var k = usb.kind(e.name); return e.isDir || k === 'video' || k === 'audio'; });
        if (!shown.length) { list.appendChild(ui.empty('folder', T("Nenhum vídeo nesta pasta"), '')); P.nav.refresh(); return; }
        if (posterMode()) {
          posterBrowser(list,
            shown.filter(function (e) { return e.isDir; }).map(function (e) { return { key: e.path, title: e.name, fn: function () { P.app.go('usb', { dir: e.path, name: params.name }); } }; }),
            shown.filter(function (e) { return !e.isDir; }).map(function (e) {
              return { key: e.path, name: e.name, size: e.size, dur: usb.durationFor(e), hist: P.history.get('usb:' + e.path), extraBadges: usb.matchSubs(e, entries).length ? ['CC'] : [],
                compat: usb.compatFor(e), register: function (node) { nodes[e.path] = node; mp4Prog(node.querySelector('.card-art'), e); },
                onKey: function (n) { if (n === 'Yellow') { ui.confirmDelete(e, entries); return true; } return false; },
                warm: function (node) { warmLater(node, e); },
                fn: function () { playQueue(usb.buildQueue(entries, e)); } };
            }));
          P.nav.refresh();
          return;
        }
        var build = function (e) {
          if (e.isDir) return ui.listItem({ key: e.path, icon: 'folder', title: e.name, cls: 'dir', fn: function () { P.app.go('usb', { dir: e.path, name: params.name }); } });
          var k = usb.kind(e.name), subs = k === 'video' ? usb.matchSubs(e, entries) : [];
          var badges = [P.compat.badge(usb.compatFor(e))].concat(fileBadges(e.name, subs.length ? ['CC'] : []));
          var hh = P.history.get('usb:' + e.path);
          var fmtMeta = function (durMs) {
            var dStr = P.fmtDuration(durMs || (hh && hh.dur) || 0);
            var prog = hh && hh.pos && !hh.done ? T("{0}% visto", Math.round(hh.pos / hh.dur * 100)) : (hh && hh.done ? T("✓ visto") : '');
            return [dStr, P.fmtSize(e.size), prog].filter(Boolean).join(' · ');
          };
          var node = ui.listItem({
            key: e.path, icon: k === 'audio' ? 'music' : 'film', title: P.prettyName(e.name), sub: e.name,
            meta: fmtMeta(usb.durationFor(e)),
            badges: badges,
            fn: function () { playQueue(usb.buildQueue(entries, e)); }
          });
          node._updateDur = function (ms) {
            var mt = node.querySelector('.li-meta');
            if (mt) mt.textContent = fmtMeta(ms);
          };
          warmLater(node, e);
          node._onKey = function (n) { if (n === 'Yellow') { ui.confirmDelete(e, entries); return true; } return false; };
          node._compat = usb.compatFor(e);
          mp4Prog(node.querySelector('.li-text'), e);
          nodes[e.path] = node;
          return node;
        };
        // pastas grandes: desenha em lotes para a lista aparecer na hora
        var i = 0;
        var batch = function () {
          var frag = document.createDocumentFragment();
          for (var n = 0; n < 30 && i < shown.length; n++, i++) frag.appendChild(build(shown[i]));
          list.appendChild(frag);
          if (i < shown.length) requestAnimationFrame(batch);
        };
        batch();
        P.nav.refresh();
      };

      var meterSlot = el('div.meter-slot');
      root.insertBefore(meterSlot, list);
      var drawMeter = function (entries) {
        usb.listStorages().then(function (sts) {
          var idx = 0; sts.forEach(function (x, i) { if (params.dir.indexOf(x.label) === 0) idx = i; });
          return usb.storageInfo().then(function (inf) {
            var u = usb.pickStorage(inf, idx, sts.length);
            meterSlot.innerHTML = '';
            if (!u || !(u.capacityKnown || u.availableKnown)) return;
            var bytes = 0; entries.forEach(function (e) { if (!e.isDir) bytes += e.size || 0; });
            meterSlot.appendChild(ui.storageMeter(u, { compact: true, folderBytes: bytes }));
          });
        });
      };
      root.appendChild(ui.legend([['yellow', T("Excluir vídeo do pendrive")], ['', T("?: atalhos do teclado")]]));
      var sig = function (es) { return es.map(function (e) { return e.name + ':' + e.size; }).join('|'); };
      var cached = usb.cachedDir(params.dir);
      if (cached) { render(cached); drawMeter(cached); } else list.appendChild(ui.loading());
      usb.listDir(params.dir).then(function (entries) {
        drawMeter(entries);
        if (cached && sig(cached) === sig(entries)) return; // nada mudou: mantém o que já está na tela
        var cur = P.nav.current(), key = cur && list.contains(cur) ? cur.dataset.key : null;
        render(entries);
        if (key) { var again = P.$$('.focusable', list).filter(function (x) { return x.dataset.key === key; })[0]; if (again) P.nav.focus(again); }
      }).catch(function (err) {
        if (cached) return;
        list.innerHTML = '';
        list.appendChild(ui.empty('usb', T("Não foi possível abrir"), err.message || String(err)));
        P.nav.refresh();
      });
    }
  };

  /* ---------- Rede / URL ---------- */
  V.net = {
    title: T("Rede"),
    render: function (root, params) {
      var urlS = P.sources.url;
      var form = el('div.form-grid');
      var fUrl = ui.input({ label: T("Endereço do vídeo, stream HLS/DASH ou lista M3U"), placeholder: 'http://192.168.0.10/filmes/filme.mkv', value: P.store.get('lastUrl', '') });
      var fSub = ui.input({ label: T("Legenda externa (opcional)"), placeholder: 'http://…/filme.pt-BR.srt' });
      var fDir = ui.input({ label: T("Pasta na rede (índice HTTP do nginx, Apache, Caddy, miniserve, python -m http.server…)"), placeholder: 'http://192.168.0.10:8080/videos/', value: P.store.get('lastDir', '') });
      var urlInput = fUrl.querySelector('input'), subInput = fSub.querySelector('input'), dirInput = fDir.querySelector('input');

      var go = function () {
        var u = urlInput.value.trim();
        if (!u) return P.toast(T("Digite um endereço"));
        if (!/^[a-z]+:\/\//i.test(u)) u = 'http://' + u;
        P.store.set('lastUrl', u);
        var subUrl = subInput.value.trim();
        if (P.ext(u) === 'm3u' || (P.ext(u) === 'm3u8' && !subUrl)) {
          P.app.busy(true);
          urlS.loadPlaylist(u).then(function (list) {
            P.app.busy(false);
            if (list === null) { urlS.remember({ url: u, title: P.prettyName(P.basename(u)) }); playQueue({ queue: [urlS.makeItem(u)], index: 0 }); }
            else { urlS.remember({ url: u, title: T("Lista: {0}", P.basename(u)), list: true }); P.app.go('playlist', { url: u, list: list }); }
          }).catch(function (e) { P.app.busy(false); P.ui.alert(T("Erro na lista"), e.message); });
          return;
        }
        urlS.remember({ url: u, title: P.prettyName(decodeURIComponent(P.basename(u))), subs: subUrl ? [subUrl] : [] });
        playQueue({ queue: [urlS.makeItem(u, { subs: subUrl ? [subUrl] : [] })], index: 0 });
      };
      var openDir = function () {
        var d = dirInput.value.trim();
        if (!d) return P.toast(T("Digite o endereço da pasta"));
        if (!/^[a-z]+:\/\//i.test(d)) d = 'http://' + d;
        if (!/\/$/.test(d)) d += '/';
        P.store.set('lastDir', d);
        var favs = P.store.get('httpDirs', []).filter(function (x) { return x !== d; }); favs.unshift(d); P.store.set('httpDirs', favs.slice(0, 12));
        P.app.go('httpdir', { url: d, root: d });
      };
      urlInput._submit = go; dirInput._submit = openDir;
      var bPlay = el('div.btn.primary.focusable', { html: P.icon('play') + '<span>' + P.escapeHtml(T("Reproduzir")) + '</span>' }); bPlay._activate = go;
      var bDir = el('div.btn.focusable', { html: T("{0}<span>Abrir pasta</span>", P.icon('folder')) }); bDir._activate = openDir;

      form.appendChild(el('div.form-block', null, [fUrl, fSub, el('div.form-actions', null, [bPlay])]));
      form.appendChild(el('div.form-block', null, [fDir, el('div.form-actions', null, [bDir])]));
      root.appendChild(form);

      var dirs = P.store.get('httpDirs', []);
      if (dirs.length) {
        root.appendChild(ui.row(T("Pastas salvas"), dirs.map(function (d) {
          return ui.card({ key: 'd-' + d, title: decodeURIComponent(d.replace(/^https?:\/\//, '').replace(/\/$/, '')), sub: T("Pasta HTTP"), icon: 'folder', color: hueFor(d),
            fn: function () { P.app.go('httpdir', { url: d, root: d }); },
            onKey: function (n) { if (n === 'Yellow') { P.store.set('httpDirs', P.store.get('httpDirs', []).filter(function (x) { return x !== d; })); P.app.refresh(); return true; } return false; } });
        })));
      }
      var rec = urlS.recent();
      if (rec.length) {
        var list = el('div.list');
        rec.forEach(function (r) {
          list.appendChild(ui.listItem({
            key: 'r-' + r.url, icon: r.list ? 'list' : 'link', title: r.title || r.url, sub: decodeURIComponent(r.url), meta: P.fmtDate(r.ts, 'short'),
            fn: function () {
              if (r.list) { urlInput.value = r.url; go(); }
              else playQueue({ queue: [urlS.makeItem(r.url, { subs: r.subs || [] })], index: 0 });
            },
            onKey: function (n) { if (n === 'Yellow') { urlS.forget(r.url); P.app.refresh(); return true; } return false; }
          }));
        });
        root.appendChild(el('h2.row-title', { text: T("Recentes") }));
        root.appendChild(list);
      }
      root.appendChild(ui.legend([['yellow', T("Remover item")], ['', T("OK no campo abre o teclado")]]));
      if (params && params.focus === 'dir') setTimeout(function () { P.nav.focus(dirInput); }, 50);
    }
  };

  V.httpdir = {
    title: T("Pasta na rede"),
    render: function (root, params) {
      var urlS = P.sources.url;
      root.appendChild(el('div.toolbar', null, [el('div.path', { text: decodeURIComponent(params.url) }), viewToggle()]));
      var list = el('div.list');
      root.appendChild(list);
      list.appendChild(ui.loading());
      urlS.listHttpDir(params.url).then(function (entries) {
        list.innerHTML = '';
        entries.sort(function (a, b) { return a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : P.naturalCompare(a.name, b.name); });
        var shown = entries.filter(function (e) { var k = urlS.kind(e.name); return e.isDir || k === 'video' || k === 'audio' || k === 'playlist'; });
        if (!shown.length) list.appendChild(ui.empty('folder', T("Nenhum vídeo aqui"), T("Esta página não parece um índice de pasta, ou não tem vídeos.")));
        var hnodes = {};
        urlS.analyze(entries, function (e, c) { ui.setCompat(hnodes[e.url], c); }, function () { return document.body.contains(list); });
        if (shown.length && posterMode()) {
          posterBrowser(list,
            shown.filter(function (e) { return e.isDir; }).map(function (e) { return { key: e.url, title: e.name, fn: function () { P.app.go('httpdir', { url: e.url, root: params.root }); } }; }),
            shown.filter(function (e) { return !e.isDir && urlS.kind(e.name) !== 'playlist'; }).map(function (e) {
              var subs = entries.filter(function (x) { return urlS.kind(x.name) === 'sub' && P.stripExt(x.name).toLowerCase().indexOf(P.stripExt(e.name).toLowerCase()) === 0; });
              return { key: e.url, name: e.name, size: e.size, hist: P.history.get('url:' + e.url), extraBadges: subs.length ? ['CC'] : [],
                compat: urlS.compatFor(e.url), register: function (node) { hnodes[e.url] = node; },
                fn: function () { playQueue(urlS.buildDirQueue(entries, e, params.url)); } };
            }));
          P.nav.refresh();
          return;
        }
        shown.forEach(function (e) {
          var k = urlS.kind(e.name);
          if (e.isDir) return list.appendChild(ui.listItem({ key: e.url, icon: 'folder', title: e.name, cls: 'dir', fn: function () { P.app.go('httpdir', { url: e.url, root: params.root }); } }));
          if (k === 'playlist') return list.appendChild(ui.listItem({ key: e.url, icon: 'list', title: e.name, fn: function () {
            urlS.loadPlaylist(e.url).then(function (l) { if (l === null) playQueue({ queue: [urlS.makeItem(e.url)], index: 0 }); else P.app.go('playlist', { url: e.url, list: l }); }).catch(function (er) { P.ui.alert(T("Erro"), er.message); });
          } }));
          var subs = entries.filter(function (s) { return urlS.kind(s.name) === 'sub' && P.stripExt(s.name).toLowerCase().indexOf(P.stripExt(e.name).toLowerCase()) === 0; });
          var hh = P.history.get('url:' + e.url);
          list.appendChild(ui.listItem({
            key: e.url, icon: k === 'audio' ? 'music' : 'film', title: P.prettyName(e.name), sub: e.name,
            meta: (e.size ? P.fmtSize(e.size) : '') + (hh && hh.pos && !hh.done ? T(" · {0}% visto", Math.round(hh.pos / hh.dur * 100)) : hh && hh.done ? T(" · ✓ visto") : ''),
            badges: [P.compat.badge(urlS.compatFor(e.url))].concat(fileBadges(e.name, subs.length ? ['CC'] : [])),
            fn: function () { playQueue(urlS.buildDirQueue(entries, e, params.url)); }
          }));
          hnodes[e.url] = list.lastChild;
        });
        P.nav.refresh();
      }).catch(function (e) {
        list.innerHTML = '';
        list.appendChild(ui.empty('server', T("Não foi possível abrir a pasta"), T("{0}. Verifique o endereço e se o servidor permite listar diretórios (autoindex).", e.message)));
        P.nav.refresh();
      });
    }
  };

  V.playlist = {
    title: T("Lista"),
    render: function (root, params) {
      var urlS = P.sources.url;
      root.appendChild(el('div.toolbar', null, [el('div.path', { text: T("{0} · {1} itens", decodeURIComponent(P.basename(params.url)), params.list.length) })]));
      var list = el('div.list');
      var queue = params.list.map(function (x) { return urlS.makeItem(x.url, { title: x.title, subtitle: x.group, poster: x.logo, list: params.url }); });
      params.list.forEach(function (x, i) {
        list.appendChild(ui.listItem({ key: x.url + i, icon: 'film', title: x.title, sub: x.group || decodeURIComponent(x.url), fn: function () { playQueue({ queue: queue, index: i }); } }));
      });
      root.appendChild(list);
    }
  };

  /* ---------- Áudio e Bluetooth ---------- */
  V.audio = {
    title: T("Áudio e Bluetooth"),
    render: function (root) {
      var ac = window.tizen && tizen.tvaudiocontrol;
      var wrap = el('div.audio-view');
      root.appendChild(wrap);

      // saída de som e volume
      var left = el('div.audio-col');
      wrap.appendChild(left);
      left.appendChild(el('div.settings-section', { text: T("Som da TV") }));
      var modeName = '—';
      try {
        var m = ac.getOutputMode();
        modeName = { PCM: T("PCM (estéreo/multicanal sem compressão)"), DOLBY: T("Dolby Digital"), DTS: 'DTS', AAC: 'AAC', DOLBY_DIGITAL_PLUS: T("Dolby Digital Plus") }[m] || m;
      } catch (e) { modeName = P.isTizen ? T("indisponível") : T("Dolby Digital Plus (teste)"); }
      left.appendChild(el('div.opt-row', null, [el('div.opt-text', null, [el('div.opt-label', { text: T("Formato de saída atual") }), el('div.opt-desc', { text: T("Definido pela TV conforme a saída (alto-falantes, HDMI ARC, Bluetooth)") })]), el('div.opt-value', { text: modeName })]));
      var vol = 15, mute = false;
      try { vol = ac.getVolume(); mute = ac.isMute(); } catch (e) { }
      var volRow = ui.rangeRow({ key: 'vol', label: T("Volume"), min: 0, max: 100, step: 1, accel: true,
        get: function () { return vol; },
        set: function (v) { vol = v; try { if (mute) { ac.setMute(false); mute = false; muteRow.querySelector('.val').textContent = T("Desligado"); } ac.setVolume(v); } catch (e) { } },
        fmt: function (v) { return String(v); }, hint: T("Vale também para fones e caixas Bluetooth conectados") });
      left.appendChild(volRow);
      var muteRow = ui.optionRow({ key: 'mute', label: T("Mudo"), options: [{ v: false, label: T("Desligado") }, { v: true, label: T("Ligado") }],
        get: function () { return mute; }, set: function (v) { mute = v; try { ac.setMute(v); } catch (e) { } } });
      left.appendChild(muteRow);
      try {
        ac.setVolumeChangeListener(function (v) {
          vol = v;
          if (!document.body.contains(volRow)) return;
          volRow.querySelector('.val').textContent = String(v);
          volRow.querySelector('.range-fill').style.width = v + '%';
        });
      } catch (e) { }
      if (!ac && P.isTizen) left.appendChild(el('div.panel-note', { text: T("O controle de volume não está disponível neste firmware.") }));

      // Bluetooth
      var right = el('div.audio-col');
      wrap.appendChild(right);
      right.appendChild(el('div.settings-section', { text: T("Fones e caixas Bluetooth") }));
      var open = ui.buttonRow({ key: 'bt', label: T("Abrir as configurações de Bluetooth da TV"), desc: T("Tenta abrir direto o menu de som da TV"), icon: 'bluetooth', fn: function () { openTvSettings(); } });
      right.appendChild(open);
      var steps = [
        ['1', T("Coloque o fone ou a caixa em modo de pareamento (geralmente segurando o botão de ligar até a luz piscar).")],
        ['2', T("Na TV: Configurações › Som › Saída de som › Lista de alto-falantes Bluetooth.")],
        ['3', T("Escolha o aparelho e confirme \"Parear e conectar\". Da próxima vez ele conecta sozinho ao ser ligado.")],
        ['4', T("Para voltar ao som da TV: Configurações › Som › Saída de som › Alto-falante da TV.")]
      ];
      var box = el('div.bt-steps');
      steps.forEach(function (st) { box.appendChild(el('div.bt-step', null, [el('div.bt-num', { text: st[0] }), el('div', { text: st[1] })])); });
      right.appendChild(box);
      right.appendChild(el('div.bt-tips', null, [
        el('div.guide-h', { text: T("Dicas") }),
        el('div.bt-tip', { text: T("Fones Bluetooth têm um pequeno atraso. A TV compensa o vídeo, mas se a legenda parecer adiantada use a sincronia rápida (botão amarelo).") }),
        el('div.bt-tip', { text: T("Áudio Dolby/DTS vira estéreo no Bluetooth; para 5.1 de verdade use HDMI ARC.") }),
        el('div.bt-tip', { text: T("A Samsung não permite que apps pareiem ou listem aparelhos Bluetooth; por isso o pareamento é feito no menu da TV.") })
      ]));
    }
  };

  function openTvSettings() {
    var fail = function () { P.ui.alert(T("Abra pelo menu da TV"), T("A TV não deixou o app abrir as configurações diretamente.\n\nNo controle: botão Início › Configurações › Som › Saída de som › Lista de alto-falantes Bluetooth.")); };
    try {
      tizen.application.getAppsInfo(function (apps) {
        var cand = apps.filter(function (a) { return /setting|menu-setting|tvsetting/i.test(a.id + ' ' + a.name); })[0];
        if (!cand) return fail();
        tizen.application.launch(cand.id, function () { }, fail);
      }, fail);
    } catch (e) { fail(); }
  }

  /* ---------- Configurações ---------- */
  V.settings = {
    title: T("Configurações"),
    render: function (root) {
      var s = function (k) { return { get: function () { return S.get(k); }, set: function (v) { S.set(k, v); } }; };
      var wrap = el('div.settings');
      var list = el('div.settings-list');
      var side = el('div.settings-side');
      wrap.appendChild(list); wrap.appendChild(side);
      root.appendChild(wrap);

      // prévia ao vivo
      var frame = el('div.sub-preview', null, [
        el('div.sp-scene'),
        el('div.sp-subs', null, el('div.sub-block.bottom', { html: T("<div class=\"sub-line\"><span>Esta é a prévia da sua legenda.</span></div><div class=\"sub-line\"><span><i>Ajuste até ficar perfeita</i> — ção, ã, é.</span></div>") }))
      ]);
      side.appendChild(el('div.side-title', { text: T("Prévia da legenda") }));
      side.appendChild(frame);
      side.appendChild(el('div.side-note', { text: T("Prévia em escala 1:2 de uma tela 1080p.") }));
      var tv = el('div.tv-card');
      side.appendChild(tv);
      var paint = function () { P.subs.applyStyle(frame.querySelector('.sp-subs'), 0.5); };
      paint();
      var unsub = function (k) { if (document.body.contains(frame) && (k === '*' || String(k).indexOf('sub') === 0)) paint(); };
      S.onChange(unsub);

      var sec = function (t) { list.appendChild(el('div.settings-section', { text: t })); };
      var add = function (r) { list.appendChild(r); };

      sec(T("Geral"));
      var curLang = P.i18n.languages.filter(function (l) { return l.code === P.i18n.code; })[0];
      add(ui.buttonRow({ key: 'uiLang', label: T("Idioma do app") + '  ·  Language', desc: (curLang ? curLang.name : P.i18n.code) + (P.i18n.isAuto() ? ' — ' + T("igual ao da TV") : ''), icon: 'globe', fn: function () { ui.languagePicker(); } }));
      var fName = ui.input({ label: T("Seu nome (aparece na saudação da tela inicial)"), value: S.get('userName') || '', placeholder: T("Opcional") });
      fName.classList.add('settings-field');
      (function (inp) {
        var save = function () { S.set('userName', inp.value.trim()); };
        inp._submit = save; inp.addEventListener('change', save); inp.addEventListener('blur', save);
      })(fName.querySelector('input'));
      list.appendChild(fName);

      sec(T("Legendas"));
      subRows(true).forEach(add);
      var LANGS = ['por', 'eng', 'spa', 'fre', 'ger', 'ita', 'jpn', 'kor', 'chi', 'hin', 'ara', 'ben', 'rus', 'urd', 'tur', 'pol', 'dut'].map(function (c) { return { v: c, label: P.langName(c) }; });
      add(ui.optionRow(Object.assign({ label: T("Idioma preferido da legenda"), options: LANGS }, s('subLang'))));
      add(ui.optionRow(Object.assign({ label: T("Ativar legenda automaticamente"), desc: T("Inteligente: liga quando o áudio não está no seu idioma; senão mostra só as forçadas"), options: [
        { v: 'smart', label: T("Inteligente") }, { v: 'always', label: T("Sempre") }, { v: 'never', label: T("Nunca") }] }, s('subAuto'))));
      add(ui.optionRow(Object.assign({ label: T("Baixar legenda sozinho quando faltar"), desc: T("Se não houver legenda no seu idioma, busca no OpenSubtitles e baixa a feita para o arquivo"), options: [
        { v: 'hash', label: T("Só com sincronia exata") }, { v: 'best', label: T("Melhor resultado") }, { v: 'off', label: T("Desligado") }] }, s('autoSubDownload'))));
      add(ui.toggleRow(Object.assign({ label: T("Corrigir velocidade da legenda sozinho"), desc: T("Detecta legenda de outra versão (25 x 23,976 qps) e ajusta") }, s('autoFps'))));
      add(ui.buttonRow({ label: T("Restaurar estilo padrão da legenda"), icon: 'resume', fn: function () { S.reset('sub'); P.app.refresh(); P.toast(T("Estilo restaurado")); } }));

      sec(T("Áudio"));
      add(ui.optionRow(Object.assign({ label: T("Idioma preferido do áudio"), options: LANGS }, s('audioLang'))));
      add(ui.optionRow(Object.assign({ label: T("Segundo idioma do áudio"), options: LANGS }, s('audioFallback'))));
      add(ui.toggleRow(Object.assign({ label: T("Pular faixas DTS / TrueHD"), desc: P.tv.caps.dts ? T("Esta TV não decodifica TrueHD. Escolhe outra faixa automaticamente.") : T("Esta TV não decodifica DTS nem TrueHD. Escolhe outra faixa automaticamente.") }, s('skipUnsupportedAudio'))));

      sec(T("Reprodução"));
      add(ui.optionRow(Object.assign({ label: T("Proporção padrão"), options: [
        { v: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO', label: T("Automático") }, { v: 'PLAYER_DISPLAY_MODE_LETTER_BOX', label: T("Letterbox") },
        { v: 'PLAYER_DISPLAY_MODE_FULL_SCREEN', label: T("Tela cheia") }, { v: 'PLAYER_DISPLAY_MODE_ORIGIN_SIZE', label: T("Tamanho original") }] }, s('displayMode'))));
      add(ui.optionRow(Object.assign({ label: T("Salto ◀ ▶"), desc: T("Segure para acelerar a busca"), options: [5, 10, 15, 30].map(function (n) { return { v: n, label: T("{0} segundos", n) }; }) }, s('seekStep'))));
      add(ui.toggleRow(Object.assign({ label: T("Retomada inteligente"), desc: T("Volta alguns segundos ao continuar: 3 s se parou há pouco, até 30 s depois de dias"), }, s('smartResume'))));
      add(ui.optionRow(Object.assign({ label: T("Continuar de onde parou"), options: [{ v: 'ask', label: T("Perguntar") }, { v: 'always', label: T("Sempre") }, { v: 'never', label: T("Nunca") }] }, s('resume'))));
      add(ui.toggleRow(Object.assign({ label: T("Próximo episódio automático") }, s('autoNext'))));
      add(ui.rangeRow(Object.assign({ label: T("Contagem para o próximo"), min: 3, max: 30, step: 1, fmt: function (v) { return v + ' s'; } }, s('autoNextDelay'))));
      add(ui.rangeRow(Object.assign({ label: T("Ocultar controles após"), min: 2, max: 15, step: 1, fmt: function (v) { return v + ' s'; } }, s('osdTimeout'))));
      add(ui.toggleRow(Object.assign({ label: T("Modo 4K em streams"), desc: T("Libera as variantes UHD em HLS/DASH") }, s('mode4k'))));
      add(ui.optionRow(Object.assign({ label: T("Buffer de rede"), desc: T("Aumente se o vídeo travar em Wi-Fi"), options: [{ v: 0, label: T("Padrão") }, { v: 5, label: '5 s' }, { v: 10, label: '10 s' }, { v: 20, label: '20 s' }, { v: 30, label: '30 s' }] }, s('bufferSecs'))));
      add(ui.toggleRow(Object.assign({ label: T("Relógio nos controles") }, s('showClockInOsd'))));
      add(ui.optionRow(Object.assign({ label: T("Pular abertura e créditos"), desc: T("Usa marcadores do Jellyfin ou capítulos do MKV chamados \"Opening\", \"Abertura\", \"Ending\", \"Créditos\"…"), options: [
        { v: 'button', label: T("Mostrar botão") }, { v: 'auto', label: T("Pular sozinho") }, { v: 'off', label: T("Desligado") }] }, s('skipSegments'))));
      add(ui.optionRow(Object.assign({ label: T("Jellyfin: modo de reprodução"), desc: T("Automático: direto, convertendo só áudio DTS/TrueHD"), options: [{ v: 'auto', label: T("Automático") }, { v: 'direct', label: T("Sempre direto") }, { v: 'transcode', label: T("Sempre converter") }] }, s('jfDirect'))));
      add(ui.toggleRow(Object.assign({ label: T("Streams na qualidade máxima"), desc: T("HLS/DASH começam na maior resolução, sem a fase borrada inicial") }, s('maxQuality'))));

      sec(T("Imagem"));
      add(ui.buttonRow({ label: T("Guia de ajustes de imagem da TV"), desc: T("Configurações recomendadas para vídeos 1080p e para HDR"), icon: 'image', fn: function () { P.ui.imageGuide(0); } }));

      sec(T("Aparência"));
      add(ui.toggleRow(Object.assign({ label: T("Modo leve"), desc: T("Desliga animações, sombras e efeitos — navegação mais rápida em TVs lentas"), after: function (v) { document.body.classList.toggle('lite', !!v); } }, s('liteMode'))));
      add(ui.optionRow(Object.assign({ label: T("Pastas do USB e da rede"), desc: T("Pôsteres precisam da chave do TMDB"), options: [{ v: 'posters', label: T("Pôsteres") }, { v: 'list', label: T("Lista") }] }, s('folderView'))));

      sec(T("Contas e chaves"));
      list.appendChild(el('div.opt-desc.keys-help', { text: T("As chaves são gratuitas. TMDB: themoviedb.org › Configurações › API (use a \"Chave da API\" ou o \"Token de leitura\"). OpenSubtitles: opensubtitles.com/consumers. Dá para preencher no arquivo chaves.json no PC antes de instalar e evitar digitar com o controle.") }));
      [['tmdbKey', T("Chave do TMDB (capas e sinopses)"), 'text'], ['osApiKey', T("Chave da API do OpenSubtitles"), 'text'], ['osUser', T("Usuário do OpenSubtitles (opcional)"), 'text'], ['osPass', T("Senha do OpenSubtitles (opcional)"), 'password']].forEach(function (k) {
        var f = ui.input({ label: k[1] + (P.credFromFile(k[0]) ? T(" — usando chaves.json") : ''), type: k[2], value: S.get(k[0]), placeholder: P.credFromFile(k[0]) ? T("(definida no chaves.json)") : '' });
        f.classList.add('settings-field');
        var inp = f.querySelector('input');
        var save = function () { S.set(k[0], inp.value.trim()); if (k[0] === 'osUser' || k[0] === 'osPass') P.store.del('osToken'); };
        inp._submit = save; inp.addEventListener('change', save); inp.addEventListener('blur', save);
        list.appendChild(f);
      });
      add(ui.buttonRow({ label: T("Limpar cache de capas"), icon: 'trash', fn: function () { P.tmdb.clearCache(); P.toast(T("Cache de capas limpo")); } }));

      sec(T("Arquivos"));
      add(ui.toggleRow(Object.assign({ label: T("Mostrar arquivos ocultos") }, s('showHidden'))));
      add(ui.buttonRow({ label: T("Limpar \"Continuar assistindo\""), icon: 'trash', danger: true, fn: function () { ui.confirm(T("Limpar histórico?"), T("As posições salvas serão apagadas."), [{ label: T("Limpar"), danger: true, fn: function () { P.history.clear(); P.toast(T("Histórico limpo")); } }, { label: T("Cancelar") }]); } }));
      add(ui.buttonRow({ label: T("Restaurar todas as configurações"), icon: 'resume', danger: true, fn: function () { ui.confirm(T("Restaurar tudo?"), '', [{ label: T("Restaurar"), danger: true, fn: function () { S.reset(); P.app.refresh(); } }, { label: T("Cancelar") }]); } }));

      // doação e sobre
      sec(T("Doação"));
      list.appendChild(ui.donateBlock());

      // cartão da TV
      tv.appendChild(el('div.side-title', { text: T("Sua TV") }));
      [[T("Modelo"), P.tv.model || '—'], [T("Firmware"), P.tv.firmware || '—'], ['Tizen', P.tv.tizen || '—'], [T("Tela"), P.tv.panel + (P.tv.year ? ' · ' + P.tv.year : '')], [T("HDR10 / HDR10+ / HLG"), P.tv.hdr ? T("Sim") : '—'], [T("Motor de vídeo"), P.hasAVPlay ? T("AVPlay (hardware)") : T("HTML5 (modo de teste)")], ['Prisma', 'v' + P.version]].forEach(function (r) {
        tv.appendChild(el('div.info-row', null, [el('div.ik', { text: r[0] }), el('div.iv', { text: r[1] })]));
      });
    }
  };
})();
