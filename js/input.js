/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Teclado (atalhos, busca por letra, ajuda) e controles de videogame (Xbox / DualSense / genéricos). */
(function () {
  'use strict';

  /* ================= Teclado ================= */
  var PLAYER_KEYS = {
    ' ': 'PlayPause', k: 'PlayPause', j: 'JumpBack', l: 'JumpFwd', c: 'Red', a: 'Green', i: 'Info', y: 'Yellow',
    s: 'Stop', n: 'Next', p: 'Prev', '[': 'SubDelayMinus', ']': 'SubDelayPlus', t: 'Timer', '?': 'Help', h: 'Help'
  };
  var ta = { buf: '', t: 0 };

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  /* digitar letras numa lista pula para o item que começa com elas */
  function typeahead(ch) {
    var now = Date.now();
    ta.buf = now - ta.t < 1000 ? ta.buf + ch : ch;
    ta.t = now;
    var root = document.getElementById('view');
    var items = P.$$('.list-item.focusable, .card.focusable', root);
    var title = function (el) { var t = el.querySelector('.li-title, .card-title'); return norm(t ? t.textContent : el.textContent); };
    var q = norm(ta.buf);
    var cur = P.nav.current(), start = Math.max(0, items.indexOf(cur));
    // uma letra repetida avança entre itens com a mesma inicial
    var repeat = ta.buf.length > 1 && ta.buf.split('').every(function (c) { return c === ta.buf[0]; });
    if (repeat) q = q[0];
    var from = repeat || ta.buf.length === 1 ? start + 1 : start;
    for (var i = 0; i < items.length; i++) {
      var el = items[(from + i) % items.length];
      if (title(el).indexOf(q) === 0) { P.nav.focus(el); break; }
    }
    P.toast(T("Buscar: {0}", ta.buf.toUpperCase()), 900);
  }

  function pageMove(dir, n) { for (var i = 0; i < (n || 6); i++) if (!P.nav.move(dir)) break; }
  function edge(last) {
    var items = P.$$('.focusable', document.getElementById('view')).filter(function (el) { return el.offsetParent; });
    if (items.length) P.nav.focus(last ? items[items.length - 1] : items[0]);
  }

  /* chamado antes do mapeamento padrão. true = tecla tratada */
  function preKey(ev) {
    if (helpModal) { helpModal.close(); helpModal = null; return true; }
    var key = ev.key || '';
    var ch = key.length === 1 ? key.toLowerCase() : '';
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return false;
    var modal = P.ui.topModal && P.ui.topModal();
    if (P.player.isActive()) {
      if (modal) return false;
      if (ch && PLAYER_KEYS[ch]) { P.app.handleKey(PLAYER_KEYS[ch]); return true; }
      return false;
    }
    if (modal) return false;
    if (key === '?') { showHelp(); return true; }
    if (key === 'Home') { edge(false); return true; }
    if (key === 'End') { edge(true); return true; }
    if (key === 'Tab') {
      var cur = P.nav.current();
      if (cur && cur.classList.contains('menu-item')) { var first = P.$('#view .focusable'); if (first) P.nav.focus(first); }
      else P.nav.focus(P.$('.menu-item.active') || P.$('.menu-item'));
      return true;
    }
    if (ch && /[a-z0-9à-ú]/i.test(ch) && P.$('#view .list-item, #view .card')) { typeahead(ch); return true; }
    return false;
  }

  /* ================= Ajuda ================= */
  var helpModal = null;
  function showHelp() {
    var el = P.el;
    var col = function (title, rows) {
      return el('div.help-col', null, [el('div.guide-h', { text: title })].concat(rows.map(function (r) {
        return el('div.help-row', null, [el('span.kbd', { text: r[0] }), el('span', { text: r[1] })]);
      })));
    };
    var body = el('div.help-grid', null, [
      col(T("Teclado — no player"), [
        [T("Espaço / K"), T("Pausar / continuar")], ['J / L', T("Voltar / avançar 10 s")], ['◀ ▶', T("Buscar (segure para acelerar)")],
        ['C', T("Legendas")], ['A', T("Áudio")], ['Y', T("Sincronia rápida da legenda")], ['[ ]', T("Atraso da legenda −/+ 0,1 s")],
        ['N / P', T("Próximo / anterior")], [T("PgUp / PgDn"), T("Capítulo seguinte / anterior")], ['T', T("Timer de desligamento")],
        ['I', T("Informações")], ['0–9', T("Ir para 0%–90%")], [T("S / Esc"), T("Parar / voltar")]
      ]),
      col(T("Teclado — nas telas"), [
        [T("Letras"), T("Pula para o item com aquela inicial")], [T("Home / End"), T("Primeiro / último item")], [T("PgUp / PgDn"), T("Rolar uma página")],
        ['Tab', T("Alternar menu lateral e conteúdo")], ['Enter', T("Abrir")], [T("Esc / Backspace"), T("Voltar")], ['F1–F4', T("Teclas coloridas")], ['?', T("Esta ajuda")]
      ]),
      col(T("Controle Xbox / DualSense"), [
        ['A / ✕', T("Confirmar · pausar")], ['B / ◯', T("Voltar")], ['X / ▢', T("Pausar · (listas) excluir/remover")], ['Y / △', T("Legendas · (listas) configurações")],
        [T("LB / L1 · RB / R1"), T("Voltar / avançar 10 s · rolar página")], [T("LT / L2 · RT / R2"), T("Capítulo anterior / seguinte")],
        [T("View / Create"), T("Sincronia rápida · (telas) ajuda")], [T("Menu / Options"), T("Informações")], [T("Analógico / D-pad"), T("Navegar")], [T("Xbox / PS"), T("Parar · ir para o início")]
      ])
    ]);
    var ok = el('div.btn.primary.focusable', { text: T("Fechar") });
    var m = P.ui.modal([el('div.modal-title', { text: T("Atalhos") }), body, el('div.modal-actions', null, [ok])], function () { m.close(); helpModal = null; });
    ok._activate = function () { m.close(); helpModal = null; };
    m.wrap.querySelector('.modal').classList.add('help');
    helpModal = m;
  }

  /* ================= Controles (Gamepad API) ================= */
  var BTN = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'VIEW', 9: 'MENU', 10: 'L3', 11: 'R3', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right', 16: 'HOME' };
  var REPEATABLE = { Up: 1, Down: 1, Left: 1, Right: 1, LB: 1, RB: 1 };
  var state = {}, timer = null, known = {};

  function resolve(b) {
    var inPlayer = P.player.isActive() && !(P.ui.topModal && P.ui.topModal());
    var dirs = { Up: 1, Down: 1, Left: 1, Right: 1 };
    if (dirs[b]) return b;
    if (b === 'A') return 'Enter';
    if (b === 'B') return 'Back';
    if (inPlayer) {
      return { X: 'PlayPause', Y: 'Red', LB: 'JumpBack', RB: 'JumpFwd', LT: 'ChannelDown', RT: 'ChannelUp', VIEW: 'Yellow', MENU: 'Info', HOME: 'Stop' }[b] || null;
    }
    if (b === 'LB') { pageMove('Up'); return null; }
    if (b === 'RB') { pageMove('Down'); return null; }
    if (b === 'VIEW') { showHelp(); return null; }
    if (b === 'HOME') { if (P.ui.topModal && P.ui.topModal()) return 'Back'; P.app.go('home', null, { reset: true }); return null; }
    return { X: 'Yellow', Y: 'Blue', MENU: 'Blue', LT: 'ChannelDown', RT: 'ChannelUp' }[b] || null;
  }

  function fire(b) {
    if (helpModal && b !== 'Up' && b !== 'Down') { helpModal.close(); helpModal = null; return; }
    var name = resolve(b);
    if (name) P.app.handleKey(name);
  }

  function poll() {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    var any = false, now = Date.now();
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i];
      if (!gp || !gp.connected) continue;
      any = true;
      if (!known[gp.index]) {
        known[gp.index] = gp.id;
        var nm = /xbox|xinput|045e/i.test(gp.id) ? T("Controle Xbox") : /dualsense|wireless controller|054c|playstation/i.test(gp.id) ? 'DualSense' : T("Controle");
        P.toast(T("🎮 {0} conectado. Aperte View/Create para ver os atalhos.", nm), 4000);
      }
      var pressed = {};
      gp.buttons.forEach(function (bt, idx) {
        var on = typeof bt === 'object' ? (bt.pressed || bt.value > 0.5) : bt > 0.5;
        if (on && BTN[idx]) pressed[BTN[idx]] = 1;
      });
      // analógico esquerdo vira direcional
      var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, dz = 0.55;
      if (Math.abs(ax) > dz || Math.abs(ay) > dz) {
        if (Math.abs(ax) > Math.abs(ay)) pressed[ax > 0 ? 'Right' : 'Left'] = 1; else pressed[ay > 0 ? 'Down' : 'Up'] = 1;
      }
      var st = state[gp.index] || (state[gp.index] = {});
      Object.keys(BTN).map(function (k) { return BTN[k]; }).forEach(function (b) {
        var s = st[b];
        if (pressed[b]) {
          if (!s) { st[b] = { t0: now, next: now + 380 }; fire(b); }
          else if (REPEATABLE[b] && now >= s.next) { s.next = now + (now - s.t0 > 1500 ? 60 : 110); fire(b); }
        } else if (s) delete st[b];
      });
    }
    if (!any) { stop(); Object.keys(known).forEach(function (k) { delete known[k]; }); }
  }
  function start() { if (!timer) timer = setInterval(poll, 40); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  if (navigator.getGamepads) {
    window.addEventListener('gamepadconnected', start);
    window.addEventListener('gamepaddisconnected', function (e) { P.toast(T("🎮 Controle desconectado"), 2500); delete known[e.gamepad.index]; });
    // alguns sistemas só avisam depois do primeiro botão: verifica de vez em quando
    setInterval(function () {
      if (timer) return;
      var pads = navigator.getGamepads();
      for (var i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) { start(); break; }
    }, 1500);
  }

  P.input = { preKey: preKey, showHelp: showHelp, pageMove: pageMove, _poll: poll };
})();
