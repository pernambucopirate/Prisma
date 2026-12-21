#!/usr/bin/env node
/* Lists every text passed to T("…") in js/ and checks the files in js/lang/.
 * Usage: node tools/i18n-keys.js            -> summary of missing/unused keys per language
 *        node tools/i18n-keys.js --json     -> prints the keys as JSON (for translators)
 * Needs: npm install acorn acorn-walk (only for this tool; the app has no dependencies). */
var fs = require('fs'), path = require('path');
var acorn = require('acorn'), walk = require('acorn-walk');
var ROOT = path.join(__dirname, '..');
function jsFiles(dir) {
  return fs.readdirSync(dir).reduce(function (a, f) {
    var p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) return f === 'lang' ? a : a.concat(jsFiles(p));
    return /\.js$/.test(f) ? a.concat(p) : a;
  }, []);
}
var keys = {}, bad = [];
jsFiles(path.join(ROOT, 'js')).forEach(function (f) {
  var src = fs.readFileSync(f, 'utf8');
  var ast = acorn.parse(src, { ecmaVersion: 5, locations: true });
  walk.simple(ast, {
    CallExpression: function (n) {
      if (n.callee.type !== 'Identifier' || n.callee.name !== 'T') return;
      var a = n.arguments[0];
      if (a && a.type === 'Literal' && typeof a.value === 'string') keys[a.value] = (keys[a.value] || 0) + 1;
      else bad.push(path.relative(ROOT, f) + ':' + n.loc.start.line);
    }
  });
});
var list = Object.keys(keys).sort();
if (process.argv.indexOf('--json') >= 0) { process.stdout.write(JSON.stringify(list, null, 1) + '\n'); process.exit(0); }
console.log(list.length + ' texts');
if (bad.length) console.log('T() without a literal text (cannot be translated):', bad.join(', '));
var langDir = path.join(ROOT, 'js', 'lang'), failed = false;
(fs.existsSync(langDir) ? fs.readdirSync(langDir) : []).filter(function (f) { return /\.js$/.test(f); }).forEach(function (f) {
  var table = {};
  global.PRISMA_I18N = { add: function (code, t) { table = t; } };
  require(path.join(langDir, f));
  var miss = list.filter(function (k) { return !table[k]; });
  var unused = Object.keys(table).filter(function (k) { return !keys[k]; });
  var ph = list.filter(function (k) {
    if (!table[k]) return false;
    var want = (k.match(/\{\d+\}/g) || []).sort().join(), got = (table[k].match(/\{\d+\}/g) || []).sort().join();
    return want !== got;
  });
  if (ph.length) failed = true;
  console.log(f + ': ' + (list.length - miss.length) + '/' + list.length + ' translated' +
    (miss.length ? ', missing ' + miss.length : '') + (unused.length ? ', unused ' + unused.length : '') + (ph.length ? ', PLACEHOLDER MISMATCH ' + ph.length + ': ' + JSON.stringify(ph.slice(0, 5)) : ''));
});
// A wrong placeholder breaks the text on screen, so it fails CI. Missing texts only fall back to Portuguese.
if (failed) process.exit(1);
