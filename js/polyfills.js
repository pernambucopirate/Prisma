/* Prisma Player — polyfills for older Samsung TV web engines.
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Tizen 2.3/2.4 (2015–2016) use an old WebKit and Tizen 3.0/4.0 (2017–2018) use Chromium 47/56.
 * Everything here is only installed when the engine does not have it, so newer TVs run their
 * native versions. The app code itself is plain ES5 (checked with `acorn --ecma5`). */
(function () {
  'use strict';
  var AP = Array.prototype, SP = String.prototype, EP = window.Element && Element.prototype;
  function def(obj, name, fn) {
    if (!obj || obj[name]) return;
    try { Object.defineProperty(obj, name, { value: fn, configurable: true, writable: true }); } catch (e) { obj[name] = fn; }
  }

  /* ---------- Object / Array / String / Number ---------- */
  def(Object, 'assign', function (target) {
    if (target == null) throw new TypeError('Cannot convert undefined or null to object');
    var to = Object(target);
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (src == null) continue;
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) to[k] = src[k];
    }
    return to;
  });
  def(Object, 'values', function (o) { return Object.keys(o).map(function (k) { return o[k]; }); });
  def(Object, 'entries', function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); });
  def(AP, 'find', function (fn, t) { for (var i = 0; i < this.length; i++) if (fn.call(t, this[i], i, this)) return this[i]; return undefined; });
  def(AP, 'findIndex', function (fn, t) { for (var i = 0; i < this.length; i++) if (fn.call(t, this[i], i, this)) return i; return -1; });
  def(AP, 'includes', function (v, from) { for (var i = from || 0; i < this.length; i++) if (this[i] === v || (v !== v && this[i] !== this[i])) return true; return false; });
  def(AP, 'fill', function (v, s, e) {
    var len = this.length; s = s == null ? 0 : (s < 0 ? Math.max(len + s, 0) : Math.min(s, len)); e = e == null ? len : (e < 0 ? Math.max(len + e, 0) : Math.min(e, len));
    for (var i = s; i < e; i++) this[i] = v; return this;
  });
  def(Array, 'from', function (src, fn, t) {
    var out = [], i;
    if (src == null) return out;
    if (typeof src.length === 'number') { for (i = 0; i < src.length; i++) out.push(fn ? fn.call(t, src[i], i) : src[i]); return out; }
    if (typeof src.forEach === 'function') { i = 0; src.forEach(function (v) { out.push(fn ? fn.call(t, v, i++) : v); }); }
    return out;
  });
  def(SP, 'startsWith', function (s, p) { p = p || 0; return this.substr(p, String(s).length) === String(s); });
  def(SP, 'endsWith', function (s, len) { var str = String(this); len = len === undefined ? str.length : len; s = String(s); return str.slice(len - s.length, len) === s; });
  def(SP, 'includes', function (s, p) { return this.indexOf(s, p || 0) !== -1; });
  def(SP, 'repeat', function (n) { var r = '', s = String(this); n = Math.floor(n) || 0; while (n-- > 0) r += s; return r; });
  def(SP, 'padStart', function (len, fill) {
    var s = String(this); fill = fill === undefined ? ' ' : String(fill); len = len >> 0;
    if (s.length >= len || !fill) return s;
    var need = len - s.length; while (fill.length < need) fill += fill; return fill.slice(0, need) + s;
  });
  def(SP, 'padEnd', function (len, fill) {
    var s = String(this); fill = fill === undefined ? ' ' : String(fill); len = len >> 0;
    if (s.length >= len || !fill) return s;
    var need = len - s.length; while (fill.length < need) fill += fill; return s + fill.slice(0, need);
  });
  def(SP, 'trimStart', function () { return String(this).replace(/^\s+/, ''); });
  def(SP, 'trimEnd', function () { return String(this).replace(/\s+$/, ''); });
  /* sem tabela Unicode: devolve a string (só é usado para tirar acentos na busca por letra) */
  def(SP, 'normalize', function () { return String(this); });
  def(Number, 'isFinite', function (v) { return typeof v === 'number' && isFinite(v); });
  def(Number, 'isNaN', function (v) { return typeof v === 'number' && v !== v; });
  def(Number, 'isInteger', function (v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; });
  def(Math, 'trunc', function (v) { return v < 0 ? Math.ceil(v) : Math.floor(v); });
  def(Math, 'sign', function (v) { v = +v; return v === 0 || v !== v ? v : (v > 0 ? 1 : -1); });
  def(Math, 'log10', function (v) { return Math.log(v) / Math.LN10; });

  /* ---------- Typed arrays (Tizen 2.x/3.0 lack slice/fill/indexOf on them) ---------- */
  ['Uint8Array', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array'].forEach(function (n) {
    var C = window[n]; if (!C) return;
    var p = C.prototype;
    def(p, 'slice', function (s, e) { var sub = this.subarray(s, e); var out = new C(sub.length); out.set(sub); return out; });
    def(p, 'fill', AP.fill);
    def(p, 'indexOf', AP.indexOf);
    def(p, 'forEach', AP.forEach);
    def(p, 'map', function (fn, t) { var out = new C(this.length); for (var i = 0; i < this.length; i++) out[i] = fn.call(t, this[i], i, this); return out; });
    def(p, 'join', AP.join);
    def(p, 'every', AP.every);
    def(p, 'some', AP.some);
    def(p, 'reduce', AP.reduce);
  });
  if (window.ArrayBuffer) def(ArrayBuffer.prototype, 'slice', function (s, e) {
    var src = new Uint8Array(this); s = s || 0; e = e === undefined ? src.length : e;
    if (s < 0) s += src.length; if (e < 0) e += src.length;
    var out = new Uint8Array(Math.max(0, e - s)); out.set(src.subarray(s, e)); return out.buffer;
  });

  /* ---------- DOM ---------- */
  if (EP) {
    def(EP, 'matches', EP.webkitMatchesSelector || EP.msMatchesSelector);
    def(EP, 'closest', function (sel) { var n = this; while (n && n.nodeType === 1) { if (n.matches(sel)) return n; n = n.parentNode; } return null; });
    def(EP, 'remove', function () { if (this.parentNode) this.parentNode.removeChild(this); });
    def(EP, 'prepend', function (n) { this.insertBefore(typeof n === 'string' ? document.createTextNode(n) : n, this.firstChild); });
    def(EP, 'append', function () { for (var i = 0; i < arguments.length; i++) { var n = arguments[i]; this.appendChild(typeof n === 'string' ? document.createTextNode(n) : n); } });
  }
  if (window.CharacterData) def(CharacterData.prototype, 'remove', function () { if (this.parentNode) this.parentNode.removeChild(this); });
  if (window.NodeList) def(NodeList.prototype, 'forEach', AP.forEach);
  if (window.HTMLCollection) def(HTMLCollection.prototype, 'forEach', AP.forEach);
  /* classList.toggle(nome, forçar): o segundo argumento não existe no WebKit do Tizen 2.3 */
  (function () {
    try {
      var t = document.createElement('i');
      t.classList.toggle('x', false);
      if (!t.classList.contains('x')) return;
      var orig = DOMTokenList.prototype.toggle;
      DOMTokenList.prototype.toggle = function (n, force) {
        if (force === undefined) return orig.call(this, n);
        if (force) this.add(n); else this.remove(n);
        return !!force;
      };
    } catch (e) { }
  })();
  if (!('dataset' in document.createElement('i')) && Object.defineProperty) {
    try {
      Object.defineProperty(EP, 'dataset', { get: function () {
        var el = this, o = {};
        Array.prototype.forEach.call(el.attributes, function (a) {
          if (a.name.indexOf('data-') !== 0) return;
          var k = a.name.slice(5).replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
          Object.defineProperty(o, k, { get: function () { return el.getAttribute(a.name); }, set: function (v) { el.setAttribute(a.name, v); }, enumerable: true });
        });
        return o;
      } });
    } catch (e) { }
  }

  /* ---------- Timing ---------- */
  if (!window.performance) window.performance = {};
  if (!performance.now) { var t0 = Date.now(); performance.now = function () { return Date.now() - t0; }; }
  window.requestAnimationFrame = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (cb) { return setTimeout(function () { cb(performance.now()); }, 16); };
  window.cancelAnimationFrame = window.cancelAnimationFrame || window.webkitCancelAnimationFrame || clearTimeout;

  /* ---------- Promise (Tizen 2.3) ---------- */
  if (typeof window.Promise !== 'function' || !window.Promise.prototype || typeof window.Promise.prototype.then !== 'function') {
    var asap = function (fn) { setTimeout(fn, 0); };
    var Pr = function (exec) {
      var self = this; self._s = 0; self._v = undefined; self._q = [];
      var settle = function (state, val) {
        if (self._s) return;
        if (state === 1 && val && (typeof val === 'object' || typeof val === 'function')) {
          var then; try { then = val.then; } catch (e) { return settle(2, e); }
          if (typeof then === 'function') {
            var done = false;
            try { then.call(val, function (v) { if (!done) { done = true; settle(1, v); } }, function (r) { if (!done) { done = true; settle(2, r); } }); }
            catch (e) { if (!done) { done = true; settle(2, e); } }
            return;
          }
        }
        self._s = state; self._v = val;
        asap(function () { self._q.forEach(function (h) { h(); }); self._q = []; });
      };
      try { exec(function (v) { settle(1, v); }, function (r) { settle(2, r); }); } catch (e) { settle(2, e); }
    };
    Pr.prototype.then = function (onOk, onFail) {
      var self = this;
      return new Pr(function (res, rej) {
        var run = function () {
          var cb = self._s === 1 ? onOk : onFail;
          if (typeof cb !== 'function') { (self._s === 1 ? res : rej)(self._v); return; }
          try { res(cb(self._v)); } catch (e) { rej(e); }
        };
        if (self._s) asap(run); else self._q.push(run);
      });
    };
    Pr.prototype['catch'] = function (fn) { return this.then(null, fn); };
    Pr.resolve = function (v) { return v instanceof Pr ? v : new Pr(function (r) { r(v); }); };
    Pr.reject = function (v) { return new Pr(function (_, r) { r(v); }); };
    Pr.all = function (list) {
      return new Pr(function (res, rej) {
        var out = [], left = list.length; if (!left) return res(out);
        list.forEach(function (p, i) { Pr.resolve(p).then(function (v) { out[i] = v; if (--left === 0) res(out); }, rej); });
      });
    };
    Pr.race = function (list) { return new Pr(function (res, rej) { list.forEach(function (p) { Pr.resolve(p).then(res, rej); }); }); };
    window.Promise = Pr;
  }
  if (!Promise.prototype['finally']) {
    Promise.prototype['finally'] = function (fn) {
      return this.then(function (v) { return Promise.resolve(fn()).then(function () { return v; }); },
        function (e) { return Promise.resolve(fn()).then(function () { throw e; }); });
    };
  }

  /* ---------- TextEncoder / TextDecoder (UTF-8, UTF-16, Latin-1 e Windows-125x) ---------- */
  if (!window.TextEncoder) {
    window.TextEncoder = function () { };
    window.TextEncoder.prototype.encode = function (str) {
      var s = unescape(encodeURIComponent(String(str || ''))), out = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    };
  }
  var nativeTD = window.TextDecoder;
  var CP1252 = [8364, 129, 8218, 402, 8222, 8230, 8224, 8225, 710, 8240, 352, 8249, 338, 141, 381, 143, 144, 8216, 8217, 8220, 8221, 8226, 8211, 8212, 732, 8482, 353, 8250, 339, 157, 382, 376];
  function decodeUtf8(b, fatal) {
    var out = '', i = 0, c, n;
    if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) i = 3;
    while (i < b.length) {
      c = b[i++];
      if (c < 0x80) { out += String.fromCharCode(c); continue; }
      if (c >= 0xC2 && c < 0xE0 && i < b.length && (b[i] & 0xC0) === 0x80) n = ((c & 31) << 6) | (b[i++] & 63);
      else if (c >= 0xE0 && c < 0xF0 && i + 1 < b.length && (b[i] & 0xC0) === 0x80 && (b[i + 1] & 0xC0) === 0x80) { n = ((c & 15) << 12) | ((b[i] & 63) << 6) | (b[i + 1] & 63); i += 2; }
      else if (c >= 0xF0 && c < 0xF5 && i + 2 < b.length && (b[i] & 0xC0) === 0x80 && (b[i + 1] & 0xC0) === 0x80 && (b[i + 2] & 0xC0) === 0x80) {
        n = ((c & 7) << 18) | ((b[i] & 63) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63); i += 3;
        n -= 0x10000; out += String.fromCharCode(0xD800 + (n >> 10), 0xDC00 + (n & 1023)); continue;
      } else { if (fatal) throw new TypeError('The encoded data was not valid.'); n = 0xFFFD; }
      out += String.fromCharCode(n);
    }
    return out;
  }
  function decodeSingle(b, table) {
    var out = '';
    for (var i = 0; i < b.length; i++) { var c = b[i]; out += String.fromCharCode(table && c >= 0x80 && c < 0xA0 ? table[c - 0x80] : c); }
    return out;
  }
  function decodeUtf16(b, le) {
    var out = '', i = (b.length >= 2 && ((le && b[0] === 0xFF && b[1] === 0xFE) || (!le && b[0] === 0xFE && b[1] === 0xFF))) ? 2 : 0;
    for (; i + 1 < b.length; i += 2) out += String.fromCharCode(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
    return out;
  }
  function Fallback(label, opts) {
    this.encoding = String(label || 'utf-8').toLowerCase().replace(/^(utf8|unicode-1-1-utf-8)$/, 'utf-8');
    this.fatal = !!(opts && opts.fatal);
    if (!/^(utf-8|utf-16(le|be)?|iso-8859-1|iso-8859-15|latin1|ascii|us-ascii|windows-1252|cp1252|x-cp1252)$/.test(this.encoding)) throw new RangeError('Unsupported encoding: ' + label);
  }
  Fallback.prototype.decode = function (buf) {
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf && buf.buffer ? buf.buffer : (buf || []));
    var e = this.encoding;
    if (e === 'utf-8') return decodeUtf8(b, this.fatal);
    if (e === 'utf-16' || e === 'utf-16le') return decodeUtf16(b, true);
    if (e === 'utf-16be') return decodeUtf16(b, false);
    return decodeSingle(b, /1252/.test(e) ? CP1252 : null);
  };
  if (!nativeTD) window.TextDecoder = Fallback;
  else {
    /* alguns motores antigos têm TextDecoder só com UTF-8: completa o resto */
    try { new nativeTD('windows-1252'); } catch (e) {
      window.TextDecoder = function (label, opts) {
        try { return new nativeTD(label, opts); } catch (err) { return new Fallback(label, opts); }
      };
    }
  }

  /* ---------- CSS.supports ---------- */
  if (!window.CSS) window.CSS = {};
  if (!CSS.supports) {
    CSS.supports = function (prop, val) {
      var s = document.createElement('i').style;
      if (/^--/.test(prop)) return false;
      try { s[prop.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); })] = val; } catch (e) { return false; }
      return !!s.length || s.cssText.indexOf(prop) >= 0;
    };
  }
})();
