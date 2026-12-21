#!/usr/bin/env python3
"""Gera css/legacy.css a partir de css/app.css para TVs cujo navegador não tem variáveis CSS
(Tizen 2.3/2.4/3.0, TVs de 2015–2017) ou CSS grid (até Tizen 4.0).
Só as regras que usam var(--…) são copiadas, com o valor já resolvido; depois vêm os ajustes de grade.
Rode de novo sempre que mudar o app.css:  python3 tools/make-legacy-css.py"""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
css = open(os.path.join(ROOT, 'css', 'app.css'), encoding='utf-8').read()
css_nc = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
root = re.search(r':root\s*\{(.*?)\}', css_nc, re.S).group(1)
vars_ = dict((m.group(1), m.group(2).strip()) for m in re.finditer(r'(--[\w-]+)\s*:\s*([^;]+);', root))

def resolve(v, depth=0):
    def rep(m):
        name, fb = m.group(1), m.group(2)
        if name in vars_: return resolve(vars_[name], depth + 1)
        return resolve(fb.strip(), depth + 1) if fb else 'initial'
    return re.sub(r'var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)', rep, v) if depth < 5 else v

out = ['/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */', '/* GERADO por tools/make-legacy-css.py — não edite à mão. Carregado só em TVs sem variáveis CSS ou sem grid. */']
# percorre blocos (inclusive dentro de @media, de forma simples)
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', css_nc):
    sel, body = m.group(1).strip(), m.group(2)
    if sel.startswith(':root') or 'var(' not in body: continue
    decls = [d.strip() for d in body.split(';') if 'var(' in d]
    res = []
    for d in decls:
        if ':' not in d: continue
        prop, val = d.split(':', 1)
        if prop.strip().startswith('--'): continue
        if '--sub-' in val:   # estilo da legenda: aplicado pelo JS (subtitles.js) nessas TVs
            val = resolve(val)
        res.append('%s: %s' % (prop.strip(), resolve(val.strip())))
    if res: out.append('%s { %s; }' % (sel, '; '.join(res)))
out.append('''
/* sem CSS grid: cartões em flex com quebra de linha */
.row-track.wrap { display: flex; flex-wrap: wrap; }
.row-track.wrap .card { margin: 0 28px 34px 0; }
.view-home .row-track.wrap.home-grid .card { margin: 0 26px 26px 0; }
html[dir="rtl"] .row-track.wrap .card { margin: 0 0 34px 28px; }
.form-grid { display: flex; }
.form-grid > * { flex: 1; margin-right: 40px; }
.form-grid > *:last-child { margin-right: 0; }''')
open(os.path.join(ROOT, 'css', 'legacy.css'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(len(out), 'regras ->', 'css/legacy.css')
