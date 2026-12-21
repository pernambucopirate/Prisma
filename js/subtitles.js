/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Legendas: parsers (SRT, VTT, ASS/SSA, SAMI, MicroDVD), renderizador próprio e estilo. */
(function () {
  'use strict';

  function ts(str) {
    // aceita 00:01:02,345 | 00:01:02.345 | 01:02.345 | 0:01:02.34 (ASS)
    var m = String(str).trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
    if (!m) return NaN;
    var frac = m[4] ? parseInt((m[4] + '00').slice(0, 3), 10) : 0;
    return ((+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + frac;
  }

  function cleanHtml(t) {
    // mantém i/b/u/br e font color; remove o resto
    return t.replace(/\r/g, '')
      .replace(/<(\/?)(i|b|u|em|strong)>/gi, function (_, s, tag) { tag = tag.toLowerCase(); tag = tag === 'em' ? 'i' : tag === 'strong' ? 'b' : tag; return '\u0001' + s + tag + '\u0002'; })
      .replace(/<font\s+color\s*=\s*["']?(#?[0-9a-z]+)["']?\s*>/gi, '\u0001span style="color:$1"\u0002')
      .replace(/<\/font>/gi, '\u0001/span\u0002')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/\{\\an?\d+\}/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\u0001/g, '<').replace(/\u0002/g, '>')
      .replace(/&amp;(nbsp|amp|lt|gt|quot|#\d+);/g, '&$1;')
      .trim();
  }

  function parseSRT(text) {
    var cues = [];
    var blocks = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
    blocks.forEach(function (b) {
      var lines = b.split('\n').filter(function (l, i) { return !(i === 0 && /^\d+\s*$/.test(l) && b.split('\n').length > 1); });
      var idx = -1;
      for (var i = 0; i < lines.length; i++) if (lines[i].indexOf('-->') >= 0) { idx = i; break; }
      if (idx < 0) return;
      var parts = lines[idx].split('-->');
      var s = ts(parts[0]), e = ts(parts[1].trim().split(/\s+/)[0]);
      if (isNaN(s) || isNaN(e)) return;
      var body = lines.slice(idx + 1).join('\n');
      if (body.trim()) cues.push({ start: s, end: e, html: cleanHtml(body), top: /\{\\an[789]\}/.test(body) });
    });
    return cues;
  }

  function parseVTT(text) {
    return parseSRT(text.replace(/^WEBVTT[^\n]*\n/, '').replace(/^(NOTE|STYLE|REGION)[\s\S]*?\n\n/gm, ''))
      .map(function (c) { c.html = c.html.replace(/<\/?(c|v|lang|ruby|rt)[^>]*>/g, ''); return c; });
  }

  function parseASS(text) {
    var cues = [], fmt = null, inEvents = false;
    text.replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      if (/^\[events\]/i.test(line)) { inEvents = true; return; }
      if (/^\[/.test(line)) { inEvents = false; return; }
      if (!inEvents) return;
      if (/^format:/i.test(line)) { fmt = line.slice(7).split(',').map(function (s) { return s.trim().toLowerCase(); }); return; }
      if (!/^dialogue:/i.test(line) || !fmt) return;
      var rest = line.slice(9).replace(/^\s+/, ''), fields = [];
      for (var i = 0; i < fmt.length - 1; i++) { var k = rest.indexOf(','); fields.push(rest.slice(0, k)); rest = rest.slice(k + 1); }
      fields.push(rest);
      var get = function (n) { return fields[fmt.indexOf(n)]; };
      var raw = get('text') || '';
      if (/\\p[1-9]/.test(raw)) return; // desenhos vetoriais
      var top = /\\an[789]/.test(raw);
      var html = raw
        .replace(/\{([^}]*)\}/g, function (_, tags) {
          var out = '';
          if (/\\i1/.test(tags)) out += '<i>'; if (/\\i0/.test(tags)) out += '</i>';
          if (/\\b1/.test(tags)) out += '<b>'; if (/\\b0/.test(tags)) out += '</b>';
          return out;
        })
        .replace(/\\N/gi, '\n').replace(/\\h/g, ' ');
      var s = ts(get('start')), e = ts(get('end'));
      if (!isNaN(s) && !isNaN(e) && html.trim()) cues.push({ start: s, end: e, html: cleanHtml(html), top: top });
    });
    cues.sort(function (a, b) { return a.start - b.start; });
    return cues;
  }

  function parseSAMI(text) {
    var cues = [], re = /<sync\s+start\s*=\s*["']?(\d+)["']?[^>]*>([\s\S]*?)(?=<sync|<\/body|$)/gi, m, list = [];
    while ((m = re.exec(text))) {
      var body = m[2].replace(/<p[^>]*>/gi, '').replace(/<\/p>/gi, '').replace(/&nbsp;/gi, ' ');
      list.push({ t: +m[1], html: cleanHtml(body) });
    }
    for (var i = 0; i < list.length; i++) {
      if (!list[i].html.replace(/<[^>]*>/g, '').trim()) continue;
      var end = i + 1 < list.length ? list[i + 1].t : list[i].t + 4000;
      cues.push({ start: list[i].t, end: end, html: list[i].html });
    }
    return cues;
  }

  function parseMicroDVD(text, fps) {
    fps = fps || 23.976;
    var cues = [];
    text.split(/\r?\n/).forEach(function (l) {
      var m = l.match(/^\{(\d+)\}\{(\d+)\}(.*)$/);
      if (!m) return;
      if (+m[1] === 1 && +m[2] === 1 && parseFloat(m[3])) { fps = parseFloat(m[3]); return; }
      cues.push({ start: m[1] / fps * 1000, end: m[2] / fps * 1000, html: cleanHtml(m[3].replace(/\|/g, '\n').replace(/\{[^}]*\}/g, '')) });
    });
    return cues;
  }

  function parse(text, hint, fps) {
    var t = text.replace(/^﻿/, '');
    var h = (hint || '').toLowerCase();
    if (/^WEBVTT/.test(t) || h === 'vtt') return parseVTT(t);
    if (/\[script info\]|\[events\]/i.test(t) || h === 'ass' || h === 'ssa') return parseASS(t);
    if (/<sami|<sync/i.test(t) || h === 'smi' || h === 'sami') return parseSAMI(t);
    if (/^\{\d+\}\{\d+\}/m.test(t) && !/-->/.test(t)) return parseMicroDVD(t, fps);
    return parseSRT(t);
  }

  /* ---------- Estilo ---------- */
  var FONTS = {
    sans: '"SamsungOne", "Samsung Sans", "TizenSans", "Roboto", "Helvetica Neue", Arial, sans-serif',
    condensed: '"SamsungOne Condensed", "Roboto Condensed", "Arial Narrow", sans-serif-condensed, sans-serif',
    serif: '"Noto Serif", Georgia, "Times New Roman", serif',
    mono: '"Roboto Mono", "DejaVu Sans Mono", "Courier New", monospace',
    rounded: '"Nunito", "Varela Round", "Arial Rounded MT Bold", "SamsungOne", sans-serif'
  };

  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function textShadow(o, outlineColor, shadow) {
    var parts = [];
    if (o > 0) {
      var steps = o <= 2 ? 8 : 16;
      for (var i = 0; i < steps; i++) {
        var a = i / steps * Math.PI * 2;
        parts.push((Math.cos(a) * o).toFixed(2) + 'px ' + (Math.sin(a) * o).toFixed(2) + 'px 0 ' + outlineColor);
      }
      parts.push('0 0 ' + (o + 1) + 'px ' + outlineColor);
    }
    if (shadow > 0) parts.push((shadow * 1.5) + 'px ' + (shadow * 1.5) + 'px ' + (shadow * 2.5) + 'px rgba(0,0,0,.85)');
    return parts.join(',') || 'none';
  }

  /* TVs sem variáveis CSS (Tizen 2.3–3.0): escreve as regras com os valores já calculados */
  var legacyN = 0;
  function legacyStyle(container, S, scale) {
    if (!container.id) container.id = 'subs-legacy-' + (++legacyN);
    var id = '#' + container.id;
    var tag = document.getElementById('style-' + container.id);
    if (!tag) { tag = document.createElement('style'); tag.id = 'style-' + container.id; document.head.appendChild(tag); }
    var pad = S.subBgOpacity > 0 ? (0.12 * S.subSize * scale) + 'px ' + (0.35 * S.subSize * scale) + 'px' : '0';
    tag.textContent =
      id + ' .sub-block.bottom{bottom:' + S.subPosition + '%}' +
      id + ' .sub-line{max-width:' + S.subMaxWidth + '%;line-height:' + (S.subLineHeight / 100).toFixed(2) + '}' +
      id + ' .sub-line span{font-family:' + (FONTS[S.subFont] || FONTS.sans) + ';font-size:' + (S.subSize * scale) + 'px;color:' + S.subColor +
      ';font-weight:' + (S.subBold ? '700' : '400') + ';text-shadow:' + textShadow(S.subOutline * scale, S.subOutlineColor, S.subShadow * scale) +
      ';background:' + (S.subBgOpacity > 0 ? hexA(S.subBgColor, S.subBgOpacity / 100) : 'transparent') + ';padding:' + pad +
      ';text-transform:' + (S.subUppercase ? 'uppercase' : 'none') + '}';
  }

  /* Aplica estilo a um contêiner de legenda (usado no player e no preview das configurações) */
  function applyStyle(container, scale) {
    var S = P.settings.all();
    scale = scale || 1;
    var st = container.style;
    st.setProperty('--sub-font', FONTS[S.subFont] || FONTS.sans);
    st.setProperty('--sub-size', (S.subSize * scale) + 'px');
    st.setProperty('--sub-color', S.subColor);
    st.setProperty('--sub-weight', S.subBold ? '700' : '400');
    st.setProperty('--sub-shadow', textShadow(S.subOutline * scale, S.subOutlineColor, S.subShadow * scale));
    st.setProperty('--sub-bg', S.subBgOpacity > 0 ? hexA(S.subBgColor, S.subBgOpacity / 100) : 'transparent');
    st.setProperty('--sub-pad', S.subBgOpacity > 0 ? (0.12 * S.subSize * scale) + 'px ' + (0.35 * S.subSize * scale) + 'px' : '0');
    st.setProperty('--sub-bottom', S.subPosition + '%');
    st.setProperty('--sub-lh', (S.subLineHeight / 100).toFixed(2));
    st.setProperty('--sub-maxw', S.subMaxWidth + '%');
    st.setProperty('--sub-transform', S.subUppercase ? 'uppercase' : 'none');
    container.classList.toggle('no-italic', !S.subItalicTags);
    if (!P.cssVars) legacyStyle(container, S, scale);
  }

  /* ---------- Renderizador ---------- */
  function Renderer(container) {
    this.el = container;
    this.cues = [];
    this.offset = 0;      // ms (positivo = legenda aparece mais tarde)
    this.scale = 1;       // velocidade: tempo no vídeo = tempo da legenda × scale + offset
    this.active = '';
    this.external = false;
    this.embeddedTimer = null;
  }
  Renderer.prototype.load = function (cues) {
    this.cues = cues.slice().sort(function (a, b) { return a.start - b.start; });
    this.external = true;
    this.active = '';
    this.el.innerHTML = '';
  };
  Renderer.prototype.clear = function () {
    this.cues = []; this.external = false; this.active = ''; this.el.innerHTML = '';
    clearTimeout(this.embeddedTimer);
  };
  Renderer.prototype.render = function (list) {
    var key = list.map(function (c) { return c.html; }).join('\u0000');
    if (key === this.active) return;
    this.active = key;
    var bottom = [], top = [];
    list.forEach(function (c) { (c.top ? top : bottom).push(c); });
    var build = function (arr, cls) {
      if (!arr.length) return '';
      return '<div class="sub-block ' + cls + '">' + arr.map(function (c) {
        return c.html.split('\n').map(function (l) { return '<div class="sub-line"><span>' + l + '</span></div>'; }).join('');
      }).join('') + '</div>';
    };
    this.el.innerHTML = build(top, 'top') + build(bottom, 'bottom');
  };
  /* Chamado a cada frame com o tempo estimado de reprodução */
  Renderer.prototype.tick = function (t) {
    if (!this.external || !this.cues.length) return;
    t = (t - this.offset) / (this.scale || 1);
    var cues = this.cues, lo = 0, hi = cues.length - 1, idx = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (cues[mid].start <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    var act = [];
    for (var i = idx; i >= 0 && i > idx - 30; i--) if (cues[i].end > t) act.unshift(cues[i]);
    this.render(act);
  };
  /* Legenda embutida vinda do AVPlay (onsubtitlechange) */
  Renderer.prototype.showEmbedded = function (text, duration) {
    if (this.external) return;
    var self = this;
    clearTimeout(this.embeddedTimer);
    var html = cleanHtml(String(text || ''));
    this.render(html ? [{ html: html }] : []);
    var dur = +duration || 0;
    if (dur > 0 && dur < 100) dur = dur * 1000; // alguns fluxos MP4 enviam duração em segundos
    if (dur > 0) this.embeddedTimer = setTimeout(function () { self.render([]); }, Math.max(500, Math.min(dur, 30000)));
  };

  P.subs = {
    parse: parse,
    cleanHtml: cleanHtml,
    applyStyle: applyStyle,
    Renderer: Renderer,
    FONTS: FONTS,
    isSubFile: function (name) { return P.SUB_EXT.indexOf(P.ext(name)) >= 0 && P.ext(name) !== 'txt'; },
    /* Detecta idioma pelo nome: filme.pt-BR.srt, filme.por.forced.srt */
    guessLang: function (name) {
      var n = P.stripExt(name).toLowerCase();
      var m = n.match(/[.\-_ \[(](pt[-_]?br|ptbr|pob|por|pt|eng|en|spa|es|jpn|ja|fre|fra|fr|ger|deu|de|ita|it|kor|ko|chi|zho|zh[-_]?cn|zh[-_]?tw|zh|rus|ru|hin|hi|ara|ar|ben|bn|urd|ur|tur|tr|pol|pl|dut|nl)(?:[.\-_ \])]|$)/);
      return m ? P.langKey(m[1]) : '';
    },
    isForced: function (name) { return /forced|forçad/i.test(name); }
  };
})();
