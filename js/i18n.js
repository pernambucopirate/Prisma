/* Prisma Player — interface languages.
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Texts are written in the code in Portuguese (the original language) through T():
 *     T("Voltando {0} s", seconds)
 * The Portuguese text is the key. Each file in js/lang/ maps those keys to one language;
 * a missing key falls back to Portuguese, so the app never shows an empty label.
 * {0}, {1}… are replaced by the extra arguments, in any order the translation needs.
 *
 * The chosen language is loaded before the rest of the app (document.write at parse time),
 * so every module already gets translated texts when it starts. Changing it restarts the app. */
(function () {
  'use strict';
  var STORE_KEY = 'prisma.uiLang';

  /* code → [name in the language itself, file in js/lang/ (empty = built in), BCP-47 for dates, right-to-left] */
  var LANGS = [
    ['pt-BR', 'Português', '', 'pt-BR', false],
    ['en', 'English', 'en', 'en-US', false],
    ['es', 'Español', 'es', 'es-ES', false],
    ['zh-CN', '中文（简体）', 'zh-CN', 'zh-CN', false],
    ['hi', 'हिन्दी', 'hi', 'hi-IN', false],
    ['fr', 'Français', 'fr', 'fr-FR', false],
    ['ar', 'العربية', 'ar', 'ar', true],
    ['bn', 'বাংলা', 'bn', 'bn-BD', false],
    ['ru', 'Русский', 'ru', 'ru-RU', false],
    ['ur', 'اردو', 'ur', 'ur-PK', true]
  ];

  function find(code) {
    code = String(code || '').toLowerCase().replace('_', '-');
    if (!code) return null;
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0].toLowerCase() === code) return LANGS[i];
    if (/^pt/.test(code)) return LANGS[0];
    if (/^zh/.test(code)) return LANGS[3];
    var base = code.split('-')[0];
    for (var j = 0; j < LANGS.length; j++) if (LANGS[j][0].toLowerCase().split('-')[0] === base) return LANGS[j];
    return null;
  }

  function stored() { try { return localStorage.getItem(STORE_KEY) || ''; } catch (e) { return ''; } }
  /* first run: TV language (navigator.language follows the TV menu language on Tizen); English if unknown */
  function detect() {
    var cands = [];
    try { if (navigator.languages) cands = cands.concat(navigator.languages); } catch (e) { }
    cands.push(navigator.language, navigator.userLanguage, navigator.browserLanguage);
    for (var i = 0; i < cands.length; i++) { var f = find(cands[i]); if (f) return f; }
    return LANGS[1];
  }

  var cur = find(stored()) || detect();
  var dict = {};

  function fmt(s, args) {
    if (!args.length) return s;
    return s.replace(/\{(\d+)\}/g, function (m, n) { var v = args[+n]; return v === undefined || v === null ? '' : String(v); });
  }

  /* T(text, arg0, arg1…) */
  window.T = function (key) {
    var s = dict.hasOwnProperty(key) && dict[key] ? dict[key] : key;
    return fmt(s, Array.prototype.slice.call(arguments, 1));
  };

  window.PRISMA_I18N = {
    languages: LANGS.map(function (l) { return { code: l[0], name: l[1], rtl: l[4] }; }),
    code: cur[0],
    locale: cur[3],
    rtl: cur[4],
    /* called by js/lang/*.js */
    add: function (code, table) { if (find(code) === cur) for (var k in table) if (table.hasOwnProperty(k)) dict[k] = table[k]; },
    set: function (code) {
      try { localStorage.setItem(STORE_KEY, code); } catch (e) { }
      location.reload();
    },
    isAuto: function () { return !stored(); },
    /* number of keys translated (shown in the settings, helps translators) */
    count: function () { return Object.keys(dict).length; }
  };

  var html = document.documentElement;
  html.setAttribute('lang', cur[3]);
  if (cur[4]) html.setAttribute('dir', 'rtl');
  html.className += ' lang-' + cur[0].toLowerCase();
  if (cur[4]) document.write('<link rel="stylesheet" href="css/rtl.css">');
  if (cur[2]) document.write('<script src="js/lang/' + cur[2] + '.js"><\/script>');
})();
