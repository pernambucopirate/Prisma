/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Leitor de capítulos de arquivos MKV/WebM (EBML) — lê só o começo do arquivo (e o ponto
 * indicado pelo SeekHead, se preciso). Funciona com USB (leitura parcial) e HTTP (Range). */
(function () {
  'use strict';
  var ID = {
    EBML: 0x1A45DFA3, Segment: 0x18538067, SeekHead: 0x114D9B74, Seek: 0x4DBB, SeekID: 0x53AB, SeekPosition: 0x53AC,
    Info: 0x1549A966, TimestampScale: 0x2AD7B1, Duration: 0x4489,
    Chapters: 0x1043A770, EditionEntry: 0x45B9, EditionFlagHidden: 0x45BD, EditionFlagDefault: 0x45DB,
    ChapterAtom: 0xB6, ChapterTimeStart: 0x91, ChapterTimeEnd: 0x92, ChapterFlagHidden: 0x98, ChapterFlagEnabled: 0x4598,
    ChapterDisplay: 0x80, ChapString: 0x85, ChapLanguage: 0x437C, ChapLanguageIETF: 0x437D, Cluster: 0x1F43B675,
    Tracks: 0x1654AE6B, TrackEntry: 0xAE, TrackType: 0x83, CodecID: 0x86, CodecPrivate: 0x63A2, Language: 0x22B59C, Name: 0x536E,
    Video: 0xE0, PixelWidth: 0xB0, PixelHeight: 0xBA, Audio: 0xE1, Channels: 0x9F, FlagDefault: 0x88,
    BlockAdditionMapping: 0x41E4, BlockAddIDType: 0x41E7, BlockAddIDExtraData: 0x41ED
  };

  function readId(b, p) {
    var first = b[p], len = 1, mask = 0x80;
    if (first === undefined) return null;
    while (len <= 4 && !(first & mask)) { mask >>= 1; len++; }
    if (len > 4 || p + len > b.length) return null;
    var v = 0;
    for (var i = 0; i < len; i++) v = v * 256 + b[p + i];
    return { v: v, len: len };
  }
  function readSize(b, p) {
    var first = b[p], len = 1, mask = 0x80;
    if (first === undefined) return null;
    while (len <= 8 && !(first & mask)) { mask >>= 1; len++; }
    if (len > 8 || p + len > b.length) return null;
    var v = first & (mask - 1), allOnes = v === mask - 1;
    for (var i = 1; i < len; i++) { v = v * 256 + b[p + i]; if (b[p + i] !== 0xFF) allOnes = false; }
    return { v: allOnes ? -1 : v, len: len }; // -1 = tamanho desconhecido
  }
  function uint(b, p, n) { var v = 0; for (var i = 0; i < n; i++) v = v * 256 + b[p + i]; return v; }
  function flt(b, p, n) {
    if (p + n > b.length) return 0;
    var dv = new DataView(b.buffer, b.byteOffset + p, n);
    return n === 4 ? dv.getFloat32(0, false) : n === 8 ? dv.getFloat64(0, false) : 0;
  }
  function parseInfo(b, start, end) {
    var scale = 1000000, dur = 0;
    each(b, start, Math.min(end, b.length), function (id, ds, size) {
      if (id === ID.TimestampScale) scale = uint(b, ds, size) || 1000000;
      else if (id === ID.Duration) dur = flt(b, ds, size);
    });
    if (!dur || !isFinite(dur) || dur <= 0) return 0;
    return Math.round(dur * scale / 1e6);
  }
  function str(b, p, n) {
    try { return new TextDecoder('utf-8').decode(b.subarray(p, p + n)).replace(/\0+$/, ''); }
    catch (e) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(b[p + i]); return s; }
  }

  /* percorre filhos de [start, end) chamando fn(id, dataStart, size) */
  function each(b, start, end, fn) {
    var p = start;
    while (p < end) {
      var id = readId(b, p); if (!id) return;
      var sz = readSize(b, p + id.len); if (!sz) return;
      var ds = p + id.len + sz.len;
      var size = sz.v < 0 ? end - ds : sz.v;
      if (fn(id.v, ds, size, p) === false) return;
      p = ds + size;
    }
  }

  function parseChapters(b, start, end) {
    var editions = [];
    each(b, start, Math.min(end, b.length), function (id, ds, size) {
      if (id !== ID.EditionEntry) return;
      var ed = { hidden: false, def: false, atoms: [] };
      each(b, ds, ds + size, function (id2, d2, s2) {
        if (id2 === ID.EditionFlagHidden) ed.hidden = !!uint(b, d2, s2);
        else if (id2 === ID.EditionFlagDefault) ed.def = !!uint(b, d2, s2);
        else if (id2 === ID.ChapterAtom) {
          var at = { start: 0, end: 0, hidden: false, enabled: true, names: [] };
          each(b, d2, d2 + s2, function (id3, d3, s3) {
            if (id3 === ID.ChapterTimeStart) at.start = uint(b, d3, s3) / 1e6;
            else if (id3 === ID.ChapterTimeEnd) at.end = uint(b, d3, s3) / 1e6;
            else if (id3 === ID.ChapterFlagHidden) at.hidden = !!uint(b, d3, s3);
            else if (id3 === ID.ChapterFlagEnabled) at.enabled = !!uint(b, d3, s3);
            else if (id3 === ID.ChapterDisplay) {
              var nm = { s: '', lang: '' };
              each(b, d3, d3 + s3, function (id4, d4, s4) {
                if (id4 === ID.ChapString) nm.s = str(b, d4, s4);
                else if (id4 === ID.ChapLanguage || id4 === ID.ChapLanguageIETF) nm.lang = str(b, d4, s4);
              });
              at.names.push(nm);
            }
          });
          ed.atoms.push(at);
        }
      });
      editions.push(ed);
    });
    var ed = editions.filter(function (e) { return e.def && !e.hidden; })[0] || editions.filter(function (e) { return !e.hidden; })[0] || editions[0];
    if (!ed) return [];
    var list = ed.atoms.filter(function (a) { return !a.hidden && a.enabled; }).map(function (a) {
      var nm = a.names.filter(function (n) { return P.langKey(n.lang) === P.settings.get('subLang'); })[0] || a.names[0];
      return { start: a.start, end: a.end || 0, title: nm ? nm.s : '' };
    }).sort(function (x, y) { return x.start - y.start; });
    list.forEach(function (c, i) { if (!c.end && list[i + 1]) c.end = list[i + 1].start; c.title = c.title || (T("Capítulo {0}{1}", i, 1)); });
    return list;
  }

  function parseTracks(b, start, end) {
    var out = [];
    each(b, start, Math.min(end, b.length), function (id, ds, size) {
      if (id !== ID.TrackEntry) return;
      var t = { type: 0, codec: '', lang: '', name: '', width: 0, height: 0, channels: 0, priv: null, dvProfile: 0 };
      each(b, ds, ds + size, function (id2, d2, s2) {
        if (id2 === ID.TrackType) t.type = uint(b, d2, s2);
        else if (id2 === ID.CodecID) t.codec = str(b, d2, s2);
        else if (id2 === ID.Language) t.lang = str(b, d2, s2);
        else if (id2 === ID.Name) t.name = str(b, d2, s2);
        else if (id2 === ID.CodecPrivate) t.priv = b.subarray(d2, Math.min(d2 + s2, d2 + 64));
        else if (id2 === ID.Video) each(b, d2, d2 + s2, function (i3, d3, s3) { if (i3 === ID.PixelWidth) t.width = uint(b, d3, s3); else if (i3 === ID.PixelHeight) t.height = uint(b, d3, s3); });
        else if (id2 === ID.Audio) each(b, d2, d2 + s2, function (i3, d3, s3) { if (i3 === ID.Channels) t.channels = uint(b, d3, s3); });
        else if (id2 === ID.BlockAdditionMapping) {
          var typ = 0, extra = null;
          each(b, d2, d2 + s2, function (i3, d3, s3) { if (i3 === ID.BlockAddIDType) typ = uint(b, d3, s3); else if (i3 === ID.BlockAddIDExtraData) extra = b.subarray(d3, d3 + s3); });
          // 'dvcC' / 'dvvC' / 'dvwC': configuração Dolby Vision -> perfil
          if ((typ === 0x64766343 || typ === 0x64767643 || typ === 0x64767743) && extra && extra.length > 3) t.dvProfile = extra[2] >> 1;
        }
      });
      out.push(t);
    });
    return out;
  }

  /* reader(offset, length) -> Promise<{chapters, tracks, durationMs}> */
  function readInfo(reader, headBuf) {
    var info = { chapters: [], tracks: null, durationMs: 0 };
    return (headBuf ? Promise.resolve(headBuf) : reader(0, 262144)).then(function (b) {
      if (!b || b.length < 64) return info;
      var segStart = -1, segEnd = b.length, chaptersPos = -1, tracksPos = -1, infoPos = -1;
      each(b, 0, b.length, function (id, ds, size) {
        if (id === ID.Segment) { segStart = ds; segEnd = Math.min(b.length, ds + size); return false; }
      });
      if (segStart < 0) return info;
      each(b, segStart, segEnd, function (id, ds, size, elStart) {
        if (id === ID.SeekHead) {
          each(b, ds, Math.min(ds + size, b.length), function (id2, d2, s2) {
            if (id2 !== ID.Seek) return;
            var sid = 0, pos = -1;
            each(b, d2, d2 + s2, function (id3, d3, s3) {
              if (id3 === ID.SeekID) sid = uint(b, d3, s3);
              else if (id3 === ID.SeekPosition) pos = uint(b, d3, s3);
            });
            if (sid === ID.Chapters && pos >= 0) chaptersPos = segStart + pos;
            if (sid === ID.Tracks && pos >= 0) tracksPos = segStart + pos;
            if (sid === ID.Info && pos >= 0) infoPos = segStart + pos;
          });
        } else if (id === ID.Info) {
          if (ds + size <= b.length) { info.durationMs = parseInfo(b, ds, ds + size); infoPos = -2; }
          else infoPos = elStart;
        } else if (id === ID.Chapters) {
          if (ds + size <= b.length) { info.chapters = parseChapters(b, ds, ds + size); chaptersPos = -2; }
          else chaptersPos = elStart;
        } else if (id === ID.Tracks) {
          if (ds + size <= b.length) { info.tracks = parseTracks(b, ds, ds + size); tracksPos = -2; }
          else tracksPos = elStart;
        } else if (id === ID.Cluster) return false;
      });
      var jobs = [];
      var fetchEl = function (pos, len, want, fn) {
        jobs.push(reader(pos, len).then(function (c) {
          each(c, 0, c.length, function (id, ds, size) { if (id === want) { fn(c, ds, ds + size); } return false; });
        }).catch(function () { }));
      };
      if (infoPos >= 0 && !info.durationMs) fetchEl(infoPos, 8192, ID.Info, function (c, a, z) { info.durationMs = parseInfo(c, a, z); });
      if (chaptersPos >= 0) fetchEl(chaptersPos, 131072, ID.Chapters, function (c, a, z) { info.chapters = parseChapters(c, a, z); });
      if (tracksPos >= 0 && !info.tracks) fetchEl(tracksPos, 131072, ID.Tracks, function (c, a, z) { info.tracks = parseTracks(c, a, z); });
      return Promise.all(jobs).then(function () { return info; });
    }).catch(function () { return info; });
  }

  /* reader(offset, length) -> Promise<Uint8Array> */
  function readChapters(reader) {
    return reader(0, 262144).then(function (b) {
      if (!b || b.length < 64) return [];
      var segStart = -1, segEnd = b.length, chaptersPos = -1, found = null;
      each(b, 0, b.length, function (id, ds, size) {
        if (id === ID.Segment) { segStart = ds; segEnd = Math.min(b.length, ds + size); return false; }
      });
      if (segStart < 0) return [];
      each(b, segStart, segEnd, function (id, ds, size, elStart) {
        if (id === ID.SeekHead) {
          each(b, ds, Math.min(ds + size, b.length), function (id2, d2, s2) {
            if (id2 !== ID.Seek) return;
            var sid = 0, pos = -1;
            each(b, d2, d2 + s2, function (id3, d3, s3) {
              if (id3 === ID.SeekID) sid = uint(b, d3, s3);
              else if (id3 === ID.SeekPosition) pos = uint(b, d3, s3);
            });
            if (sid === ID.Chapters && pos >= 0) chaptersPos = segStart + pos;
          });
        } else if (id === ID.Chapters) {
          if (ds + size <= b.length) found = parseChapters(b, ds, ds + size);
          else chaptersPos = elStart;
          return false;
        } else if (id === ID.Cluster) return false;
      });
      if (found) return found;
      if (chaptersPos < 0) return [];
      return reader(chaptersPos, 131072).then(function (c) {
        var out = [];
        each(c, 0, c.length, function (id, ds, size) {
          if (id === ID.Chapters) { out = parseChapters(c, ds, ds + size); return false; }
        });
        return out;
      });
    }).catch(function () { return []; });
  }

  /* Classifica capítulos com nome de abertura/créditos/recapitulação em "segmentos puláveis" */
  function segmentsFromChapters(chs) {
    var out = [];
    chs.forEach(function (c) {
      var t = String(c.title || '').toLowerCase().trim();
      var type = null;
      if (/^(op|opening|intro|introdu[cç][aã]o|abertura|cold open|theme|tema)\b|opening|abertura/.test(t)) type = 'intro';
      else if (/^(ed|ending|outro|credits?|cr[eé]ditos|encerramento|end credits)\b|ending|cr[eé]ditos|credits/.test(t)) type = 'outro';
      else if (/recap|resumo|previously|anteriormente/.test(t)) type = 'recap';
      else if (/preview|pr[eé]via|next episode|pr[oó]ximo epis/.test(t)) type = 'preview';
      if (type && c.end > c.start) out.push({ type: type, start: c.start, end: c.end });
    });
    return out;
  }

  P.mkv = { readInfo: readInfo, readChapters: readChapters, segmentsFromChapters: segmentsFromChapters, _parse: parseChapters };
})();
