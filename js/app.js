/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Aplicação: menu, rotas, teclas, relógio */
(function () {
  'use strict';
  var el = P.el;
  var stack = [];       // [{view, params, focusKey}]
  var currentView = null;
  var viewEl = document.getElementById('view');
  var busyEl = null;

  var MENU = [
    ['home', 'home', T("Início")],
    ['usb', 'usb', 'USB'],
    ['net', 'link', T("Rede")],
    ['jellyfin', 'server', 'Jellyfin'],
    ['audio', 'headphones', T("Áudio")],
    ['settings', 'gear', T("Configurações")]
  ];

  function buildMenu() {
    var nav = document.getElementById('menu');
    MENU.forEach(function (m) {
      var item = el('div.menu-item.focusable', { data: { view: m[0] } });
      item.innerHTML = P.icon(m[1]) + '<span>' + m[2] + '</span>';
      item._activate = function () { go(m[0], null, { reset: true }); };
      nav.appendChild(item);
    });
    var badges = document.getElementById('tv-badges');
    badges.innerHTML = (P.tv.uhd || P.tv.eightK ? '<span class="badge">' + P.tv.panel + '</span>' : '') + (P.tv.hdr ? '<span class="badge">' + (P.tv.caps.hdr10plus ? 'HDR10+' : 'HDR') + '</span>' : '') +
      '<div class="tv-model">' + P.escapeHtml(P.tv.model || '') + '</div>';
  }

  function setActiveMenu(view) {
    var root = { usb: 'usb', net: 'net', httpdir: 'net', playlist: 'net', jellyfin: 'jellyfin', audio: 'audio', settings: 'settings' }[view] || 'home';
    P.$$('.menu-item').forEach(function (m) { m.classList.toggle('active', m.dataset.view === root); });
  }

  function crumbs() {
    var parts = stack.map(function (s) { return (s.params && (s.params.title || s.params.name)) || P.views[s.view].title; });
    var c = document.getElementById('crumbs');
    c.innerHTML = parts.map(function (p, i) { return '<span class="' + (i === parts.length - 1 ? 'last' : '') + '">' + P.escapeHtml(p) + '</span>'; }).join('<span class="sep">›</span>');
  }

  function render(focusKey) {
    var top = stack[stack.length - 1];
    document.body.removeAttribute('data-jf');
    P.$$('.view-extra').forEach(function (x) { x.remove(); });
    currentView = P.views[top.view];
    viewEl.innerHTML = '';
    viewEl.scrollTop = 0;
    var root = el('div.view-root.view-' + top.view);
    viewEl.appendChild(root);
    setActiveMenu(top.view);
    crumbs();
    currentView.render(root, top.params || null);
    var target = null;
    if (focusKey) target = P.$$('.focusable', root).filter(function (x) { return x.dataset.key === focusKey; })[0];
    if (!target) target = root.querySelector('.focusable.autofocus') || root.querySelector('.focusable');
    if (P.nav.depth() <= 1) P.nav.setBase(document.getElementById('app'), target || P.$('.menu-item.active'));
    // focos que chegam depois (conteúdo assíncrono)
    if (focusKey && !target) {
      var tries = 0, iv = setInterval(function () {
        var t = P.$$('.focusable', root).filter(function (x) { return x.dataset.key === focusKey; })[0];
        if (t || ++tries > 20 || !document.body.contains(root)) { clearInterval(iv); if (t && P.nav.depth() <= 1) P.nav.focus(t); }
      }, 150);
    }
  }

  function go(view, params, opts) {
    opts = opts || {};
    var cur = P.nav.current();
    if (stack.length) stack[stack.length - 1].focusKey = cur && cur.dataset.key;
    if (opts.reset) stack = view === 'home' ? [] : [{ view: 'home' }];
    stack.push({ view: view, params: params || null });
    render();
  }
  function back() {
    if (stack.length > 1) {
      stack.pop();
      render(stack[stack.length - 1].focusKey);
      return true;
    }
    return false;
  }
  /* troca a tela atual sem empilhar (abas) */
  function replace(view, params) {
    if (!stack.length) return go(view, params);
    stack[stack.length - 1] = { view: view, params: params || null };
    render();
  }
  function refresh() {
    var cur = P.nav.current();
    render(cur && cur.dataset.key);
  }

  function busy(on) {
    if (!busyEl) { busyEl = el('div#busy', null, el('div.spinner')); document.body.appendChild(busyEl); }
    busyEl.classList.toggle('show', !!on);
  }

  function exitApp() {
    P.ui.confirm(T("Sair do Prisma?"), '', [
      { label: T("Sair"), primary: true, fn: function () { try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); } } },
      { label: T("Cancelar") }
    ]);
  }

  function activate(target) {
    if (!target) return;
    if (target.tagName === 'INPUT') { target.focus(); return; }
    if (target.classList.contains('disabled')) return;
    if (target._activate) target._activate();
  }

  /* ---------- Teclas ---------- */
  document.addEventListener('keydown', function (ev) {
    var active = document.activeElement;
    var typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    // teclado virtual da TV: Concluir (65376) / Cancelar (65385)
    if (ev.keyCode === 65376 || ev.keyCode === 65385) {
      if (typing) { var sub = active._submit; active.blur(); if (ev.keyCode === 65376 && sub) sub(); }
      ev.preventDefault(); return;
    }
    if (!typing && P.input && P.input.preKey(ev)) { ev.preventDefault(); return; }
    var name = P.keys.name(ev);
    if (!name) return;
    if (typing) {
      if (name === 'Enter') { var s2 = active._submit; active.blur(); if (s2) s2(); ev.preventDefault(); return; }
      if (name === 'Back' && ev.keyCode !== 8) { active.blur(); ev.preventDefault(); return; }
      if (name === 'Up' || name === 'Down') { active.blur(); P.nav.move(name); ev.preventDefault(); return; }
      return; // deixa digitar / mover o cursor
    }
    ev.preventDefault();
    handle(name);
  });

  function handle(name) {
    if (busyEl && busyEl.classList.contains('show')) { if (name === 'Back') busy(false); return; }

    var modal = P.ui.topModal();
    if (modal) {
      if (name === 'Back') { modal.onCancel ? modal.onCancel() : modal.close(); return; }
      var fm = P.nav.current();
      if (fm && fm._onKey && fm._onKey(name)) return;
      if (/^(Left|Right|Up|Down)$/.test(name)) { P.nav.move(name); return; }
      if (name === 'Enter') activate(fm);
      return;
    }

    if (P.player.isActive()) {
      if (P.player.handleKey(name)) return;
      var fp = P.nav.current();
      if (fp && fp._onKey && fp._onKey(name)) return;
      if (/^(Left|Right|Up|Down)$/.test(name)) { P.nav.move(name); return; }
      if (name === 'Enter') activate(fp);
      return;
    }

    var f = P.nav.current();
    if (f && f._onKey && f._onKey(name)) return;
    if (currentView && currentView.key && currentView.key(name)) return;

    switch (name) {
      case 'Left': case 'Right': case 'Up': case 'Down':
        if (!P.nav.move(name) && name === 'Left' && f && !f.classList.contains('menu-item')) {
          P.nav.focus(P.$('.menu-item.active') || P.$('.menu-item'));
        }
        return;
      case 'Enter': activate(f); return;
      case 'Back':
        if (f && f.classList.contains('menu-item') && stack.length <= 1) { exitApp(); return; }
        if (!back()) {
          if (f && !f.classList.contains('menu-item')) P.nav.focus(P.$('.menu-item.active'));
          else exitApp();
        }
        return;
      case 'Exit': exitApp(); return;
      case 'Blue': go('settings', null, { reset: true }); return;
      case 'ChannelUp': P.input.pageMove('Up'); return;
      case 'ChannelDown': P.input.pageMove('Down'); return;
      case 'Help': P.input.showHelp(); return;
    }
  }

  /* clique / mouse (útil no PC e com o ponteiro do Smart Control) */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('.focusable');
    if (!t) return;
    P.nav.focus(t, { scroll: false });
    if (t.tagName !== 'INPUT') activate(t);
  });
  document.addEventListener('mouseover', function (ev) {
    var t = ev.target.closest && ev.target.closest('.focusable');
    if (t && t !== P.nav.current()) {
      var top = P.nav.topRoot();
      if (top && top.contains(t)) P.nav.focus(t, { scroll: false });
    }
  });

  function tickClock() {
    var c = document.getElementById('clock');
    var d = new Date();
    var ds = P.fmtDate(d, 'weekday');
    c.textContent = ds.charAt(0).toUpperCase() + ds.slice(1) + '  ·  ' + P.fmtClock(d);
  }

  P.app = {
    go: go, back: back, replace: replace, refresh: refresh, busy: busy, handleKey: function (n) { handle(n); },
    onPlayerClosed: function () {
      var top = stack[stack.length - 1];
      var cur = P.nav.current();
      // atualiza progresso visível ao voltar
      if (top && /^(home|usb|httpdir|jellyfin)$/.test(top.view)) render(cur && cur.dataset.key);
    }
  };

  function init() {
    P.keys.register();
    document.body.classList.toggle('lite', !!P.settings.get('liteMode'));
    buildMenu();
    tickClock(); setInterval(tickClock, 15000);
    P.sources.usb.watchStorages(P.debounce(function () {
      P.toast(T("Dispositivo USB conectado/removido"));
      var top = stack[stack.length - 1];
      if (!P.player.isActive() && top && (top.view === 'home' || (top.view === 'usb' && !top.params))) refresh();
    }, 800));
    P.loadKeyFile().then(function () { go('home'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
