/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Navegação espacial por D-pad. Elementos com classe .focusable dentro do escopo atual. */
(function () {
  'use strict';
  var scopes = [];   // pilha: {root, last}
  var current = null;

  function visible(el) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function candidates() {
    var s = scopes[scopes.length - 1];
    if (!s) return [];
    return P.$$('.focusable', s.root).filter(function (el) { return !el.hasAttribute('disabled') && visible(el); });
  }

  function setFocus(el, opts) {
    if (current && current !== el) {
      current.classList.remove('focused');
      if (current.tagName === 'INPUT' && document.activeElement === current) current.blur();
      current.dispatchEvent(new CustomEvent('navblur'));
    }
    current = el;
    if (!el) return;
    el.classList.add('focused');
    var s = scopes[scopes.length - 1];
    if (s) s.last = el;
    if (!opts || opts.scroll !== false) scrollIntoView(el);
    el.dispatchEvent(new CustomEvent('navfocus'));
  }

  /* Rolagem do contêiner rolável mais próximo, mantendo margem */
  function scrollIntoView(el) {
    var p = el.parentElement;
    while (p && p !== document.body) {
      var cs = getComputedStyle(p);
      var oy = cs.overflowY, ox = cs.overflowX;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) {
        var r = el.getBoundingClientRect(), pr = p.getBoundingClientRect(), m = 80;
        if (r.top < pr.top + m) p.scrollTop -= (pr.top + m - r.top);
        else if (r.bottom > pr.bottom - m) p.scrollTop += (r.bottom - (pr.bottom - m));
      }
      if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) {
        var r2 = el.getBoundingClientRect(), pr2 = p.getBoundingClientRect(), m2 = 90;
        if (r2.left < pr2.left + m2) p.scrollLeft -= (pr2.left + m2 - r2.left);
        else if (r2.right > pr2.right - m2) p.scrollLeft += (r2.right - (pr2.right - m2));
      }
      p = p.parentElement;
    }
  }

  function move(dir) {
    var list = candidates();
    if (!list.length) return false;
    if (!current || list.indexOf(current) < 0) { setFocus(list[0]); return true; }
    // em carrosséis horizontais, Esquerda/Direita percorrem a própria linha sem pular verticalmente
    if (dir === 'Left' || dir === 'Right') {
      var htrack = current.closest && current.closest('.row-track:not(.wrap), .jf-track');
      if (htrack) {
        var rowItems = P.$$('.focusable', htrack).filter(function (el) { return !el.hasAttribute('disabled') && visible(el); });
        var rIdx = rowItems.indexOf(current);
        if (rIdx >= 0) {
          if (dir === 'Right') {
            if (rIdx + 1 < rowItems.length) setFocus(rowItems[rIdx + 1]);
            return true;
          }
          if (rIdx > 0) { setFocus(rowItems[rIdx - 1]); return true; }
        }
      }
    }
    var c = current.getBoundingClientRect();
    var cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    var best = null, bestScore = Infinity;
    // grupos: navegação horizontal prefere ficar na mesma linha (data-row)
    list.forEach(function (el) {
      if (el === current) return;
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      var primary, secondary, ok;
      if (dir === 'Left') { ok = r.right <= c.left + 4 || (x < cx - 4 && r.right < c.right); primary = cx - x; secondary = Math.abs(y - cy); }
      else if (dir === 'Right') { ok = r.left >= c.right - 4 || (x > cx + 4 && r.left > c.left); primary = x - cx; secondary = Math.abs(y - cy); }
      else if (dir === 'Up') { ok = r.bottom <= c.top + 4 || (y < cy - 4 && r.bottom < c.bottom); primary = cy - y; secondary = Math.abs(x - cx); }
      else { ok = r.top >= c.bottom - 4 || (y > cy + 4 && r.top > c.top); primary = y - cy; secondary = Math.abs(x - cx); }
      if (!ok || primary <= 0) return;
      // sobreposição no eixo secundário pesa muito
      var overlap;
      if (dir === 'Left' || dir === 'Right') overlap = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
      else overlap = Math.min(r.right, c.right) - Math.max(r.left, c.left);
      var score = primary + secondary * (overlap > 0 ? 0.3 : 2.5);
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) { setFocus(best); return true; }
    return false;
  }

  P.nav = {
    pushScope: function (root, focusEl) {
      scopes.push({ root: root, last: null, prev: current });
      if (current) current.classList.remove('focused');
      current = null;
      var list = candidates();
      setFocus(focusEl || root.querySelector('.focusable.autofocus') || list[0] || null);
    },
    popScope: function (root) {
      var idx = -1;
      for (var i = scopes.length - 1; i >= 0; i--) if (scopes[i].root === root) { idx = i; break; }
      if (idx < 0) return;
      var s = scopes.splice(idx, 1)[0];
      if (current) current.classList.remove('focused');
      current = null;
      var top = scopes[scopes.length - 1];
      var target = s.prev && document.body.contains(s.prev) ? s.prev : (top && top.last);
      if (target && top && top.root.contains(target)) setFocus(target, { scroll: false });
      else if (top) { var l = candidates(); setFocus(l[0] || null); }
    },
    /* Substitui a raiz do escopo base (troca de tela) */
    setBase: function (root, focusEl) {
      if (!scopes.length) scopes.push({ root: root, last: null });
      else scopes[0] = { root: root, last: null };
      if (scopes.length === 1) {
        if (current) current.classList.remove('focused');
        current = null;
        setFocus(focusEl || null);
        if (!focusEl) { var l = candidates(); setFocus(l[0] || null); }
      }
    },
    topRoot: function () { var s = scopes[scopes.length - 1]; return s && s.root; },
    depth: function () { return scopes.length; },
    focus: function (el, opts) { setFocus(el, opts); },
    current: function () { return current && document.body.contains(current) ? current : null; },
    move: move,
    refresh: function () {
      // se o foco atual sumiu do DOM, volta para o primeiro
      if (!current || !document.body.contains(current) || !visible(current)) {
        var l = candidates(); setFocus(l[0] || null);
      }
    }
  };
})();
