/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Compatibilidade de codecs com a TV (usa P.tv.caps: muda conforme o ano e o painel).
 * Analisa as faixas lidas do arquivo (MKV) ou, sem elas, o nome do arquivo. */
(function () {
  'use strict';
  var BAD_AUDIO = P.tv.caps.dts ? /^A_(TRUEHD|MLP)/i : /^A_(DTS|TRUEHD|MLP)/i;
  var IMG_SUB = /^S_(HDMV\/PGS|VOBSUB|DVBSUB|HDMV\/TEXTST)/i;

  function audioName(c) { return /TRUEHD|MLP/i.test(c) ? 'TrueHD' : /DTS/i.test(c) ? 'DTS' : c.replace(/^A_/, ''); }

  /* -> { level: 'ok'|'info'|'warn'|'block', issues: [texto], short: 'DTS' } */
  function fromTracks(tracks) {
    var r = { level: 'ok', issues: [], short: '' };
    var bump = function (lvl, msg, short) {
      var order = { ok: 0, info: 1, warn: 2, block: 3 };
      if (order[lvl] > order[r.level]) { r.level = lvl; if (short) r.short = short; }
      r.issues.push(msg);
    };
    var vids = tracks.filter(function (t) { return t.type === 1; });
    var auds = tracks.filter(function (t) { return t.type === 2; });
    var subs = tracks.filter(function (t) { return t.type === 17; });
    vids.slice(0, 1).forEach(function (v) {
      var p = v.priv;
      if (/AVC/i.test(v.codec) && p && p.length > 2 && (p[1] === 110 || p[1] === 122 || p[1] === 244))
        bump('block', T("Vídeo H.264 {0}: a TV não decodifica (comum em animes). Use a versão HEVC ou o Jellyfin.", p[1] === 110 ? T("10-bit (Hi10P)") : '4:2:2/4:4:4'), T("H.264 10-bit"));
      if (/HEVC/i.test(v.codec) && p && p.length > 2 && (p[1] & 0x1f) === 4)
        bump('block', T("Vídeo HEVC 4:2:2/4:4:4 (RExt): a TV não decodifica."), T("HEVC RExt"));
      if (/THEORA|REAL|V_QUICKTIME|PRORES/i.test(v.codec)) bump('block', T("Codec de vídeo {0} não suportado pela TV.", v.codec.replace(/^V_/, '')), v.codec.replace(/^V_/, ''));
      if (/AV1/i.test(v.codec) && !P.tv.caps.av1) bump('block', T("Vídeo AV1: só TVs Samsung de 2020 em diante decodificam. Use o Jellyfin para converter."), 'AV1');
      if (/VP9/i.test(v.codec) && !P.tv.caps.vp9) bump('block', T("Vídeo VP9: esta TV não decodifica. Use o Jellyfin para converter."), 'VP9');
      if (v.width > P.tv.caps.maxWidth + 64) bump(v.width > 4096 || !P.tv.uhd && v.width > 2600 ? 'block' : 'warn', T("Vídeo {0} px: maior que a tela da TV ({1}). Pode não tocar; o Jellyfin pode converter.", v.width, P.tv.panel), v.width > 4096 ? '8K' : '4K');
      if (v.dvProfile === 5) bump('block', T("Dolby Vision perfil 5 (sem camada HDR10): a TV não tem Dolby Vision e as cores ficam erradas (verde/roxo)."), T("DV perfil 5"));
      else if (v.dvProfile === 7 || v.dvProfile === 8) bump('info', T("Dolby Vision perfil {0}: toca como HDR10 (a TV não tem Dolby Vision).", v.dvProfile));
    });
    if (auds.length) {
      var bad = auds.filter(function (a) { return BAD_AUDIO.test(a.codec); });
      if (bad.length === auds.length) bump('block', T("Só tem áudio {0}, que a TV não decodifica: o vídeo ficaria mudo. No Jellyfin o áudio é convertido sozinho.", audioName(bad[0].codec)), audioName(bad[0].codec));
      else if (bad.length) bump('info', T("Faixa(s) {0} ignorada(s): o app usa outra faixa de áudio.", bad.map(function (a) { return audioName(a.codec) + (a.lang && a.lang !== 'und' ? ' ' + P.langName(a.lang) : ''); }).join(', ')));
    }
    if (subs.length && subs.every(function (s) { return IMG_SUB.test(s.codec); }))
      bump('info', T("Legendas embutidas só em imagem (PGS/VobSub): não aparecem. Use uma legenda externa ou \"Buscar legenda online\"."));
    return r;
  }

  /* sem as faixas: pistas no nome do arquivo */
  function fromName(name) {
    var r = { level: 'ok', issues: [], short: '', guess: true };
    var n = String(name || '');
    if (/\b(hi10p?|hi10)\b/i.test(n) || (/10.?bit/i.test(n) && /\b(x264|h\.?264|avc)\b/i.test(n))) { r.level = 'warn'; r.short = T("H.264 10-bit"); r.issues.push(T("Nome indica H.264 10-bit, que a TV não decodifica.")); }
    if (/\btrue-?hd\b/i.test(n) && !/\b(ac3|eac3|ddp|dd\+|aac)\b/i.test(n)) { if (r.level === 'ok') { r.level = 'warn'; r.short = 'TrueHD'; } r.issues.push(T("Nome indica áudio TrueHD; se não houver outra faixa, fica mudo.")); }
    else if (/\bdts(-?hd|-?ma|-?x)?\b/i.test(n) && !/\b(ac3|eac3|ddp|dd\+|aac)\b/i.test(n)) { if (r.level === 'ok') { r.level = 'warn'; r.short = 'DTS'; } r.issues.push(T("Nome indica áudio DTS; se não houver outra faixa, fica mudo.")); }
    if (/\b(dv|dovi|dolby.?vision)\b/i.test(n) && !/\bhdr(10)?\+?\b/i.test(n)) { if (r.level === 'ok') { r.level = 'warn'; r.short = 'DV'; } r.issues.push(T("Pode ser Dolby Vision sem HDR10 (perfil 5): cores erradas na TV.")); }
    return r;
  }

  P.compat = {
    fromTracks: fromTracks, fromName: fromName,
    check: function (info, name) { return info && info.tracks && info.tracks.length ? fromTracks(info.tracks) : fromName(name); },
    badge: function (c) { return c && (c.level === 'block' || c.level === 'warn') ? '⚠ ' + (c.short || T("Codec")) : ''; }
  };
})();
