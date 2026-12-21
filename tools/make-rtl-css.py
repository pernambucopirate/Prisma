#!/usr/bin/env python3
"""Gera css/rtl.css: espelha margens, recuos, bordas, alinhamento e posições horizontais de css/app.css
para árabe e urdu (escrita da direita para a esquerda). O player, a barra de progresso e a legenda
ficam como estão (o tempo continua correndo da esquerda para a direita).
Rode de novo sempre que mudar o app.css:  python3 tools/make-rtl-css.py"""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
css = re.sub(r'/\*.*?\*/', '', open(os.path.join(ROOT, 'css', 'app.css'), encoding='utf-8').read(), flags=re.S)
SKIP = re.compile(r'brand-mark:after|login-logo|html\[dir|#player-ui|#osd|#progress|range-|#subs|\.sub-|seek|knob|spinner|#buffering|modal-backdrop|#toast|:root|#av-player|#html5-video|\.sp-|preview')
SWAP = {'margin-left': 'margin-right', 'margin-right': 'margin-left', 'padding-left': 'padding-right', 'padding-right': 'padding-left',
        'border-left': 'border-right', 'border-right': 'border-left', 'left': 'right', 'right': 'left',
        'border-top-left-radius': 'border-top-right-radius', 'border-top-right-radius': 'border-top-left-radius',
        'border-bottom-left-radius': 'border-bottom-right-radius', 'border-bottom-right-radius': 'border-bottom-left-radius'}
RESET = {'margin-left': '0', 'margin-right': '0', 'padding-left': '0', 'padding-right': '0', 'border-left': 'none', 'border-right': 'none',
         'left': 'auto', 'right': 'auto', 'border-top-left-radius': '0', 'border-top-right-radius': '0', 'border-bottom-left-radius': '0', 'border-bottom-right-radius': '0'}
out = ['/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */', '/* GERADO por tools/make-rtl-css.py — não edite à mão. Carregado só em árabe e urdu. */']
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', css):
    sel, body = m.group(1).strip(), m.group(2)
    if sel.startswith('@') or SKIP.search(sel): continue
    decls = {}
    for d in body.split(';'):
        if ':' not in d: continue
        k, v = d.split(':', 1); decls[k.strip()] = v.strip()
    res = {}
    for k, v in decls.items():
        if k in SWAP:
            res[SWAP[k]] = v
            if k not in res: res[k] = decls.get(SWAP[k], RESET[k])
        elif k in ('margin', 'padding') and len(v.split()) == 4 and '!' not in v:
            a, b, c, d = v.split()
            if b != d: res[k] = ' '.join([a, d, c, b])
        elif k == 'text-align' and v in ('left', 'right'):
            res[k] = 'right' if v == 'left' else 'left'
        elif k == 'float' and v in ('left', 'right'):
            res[k] = 'right' if v == 'left' else 'left'
    if res:
        sels = ', '.join('html[dir="rtl"] ' + x.strip() for x in sel.split(','))
        out.append('%s { %s; }' % (sels, '; '.join('%s: %s' % kv for kv in res.items())))
open(os.path.join(ROOT, 'css', 'rtl.css'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(len(out) - 1, 'regras -> css/rtl.css')
