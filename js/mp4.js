/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Leitor de MP4/M4V/MOV (ISO BMFF): duração (mvhd), faixas/codecs e extração direta
 * de legendas de texto embutidas (tx3g/mov_text, text, wvtt, stpp) para o renderizador
 * próprio — contorna a falha do AVPlay em arquivos 4K HDR .mp4 via USB. */
(function () {
  'use strict';

  var TEXT_SUB_CODECS = { tx3g: 1, text: 1, wvtt: 1, stpp: 1 };
  var GENERIC_NAMES = /^(subtitle\s*handler|video\s*handler|sound\s*handler|timed\s*text.*|core\s*media.*|subtitle|subtitles|iso\s*media.*|gpas.*|bento4.*)$/i;

  function u16(b, p) { return p + 2 <= b.length ? ((b[p] << 8) | b[p + 1]) : 0; }
  function u32(b, p) { return p + 4 <= b.length ? (((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0) : 0; }
  function i32(b, p) { return p + 4 <= b.length ? ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) : 0; }
  function u64(b, p) { return u32(b, p) * 4294967296 + u32(b, p + 4); }
  function i64(b, p) { return i32(b, p) * 4294967296 + u32(b, p + 4); }
  function ascii(b, p, n) {
    var s = '', end = Math.min(p + n, b.length);
    for (var i = p; i < end; i++) s += String.fromCharCode(b[i]);
    return s;
  }

  function sliceReader(reader, headBuf) {
    return function (offset, length) {
      if (headBuf && offset >= 0 && offset + length <= headBuf.length) {
        return Promise.resolve(headBuf.subarray(offset, offset + length));
      }
      return reader(offset, length);
    };
  }

  /* Lê apenas o cabeçalho (8 ou 16 bytes) de uma caixa ISO BMFF */
  function readBoxAt(read, pos, limit) {
    if (limit && pos + 8 > limit) return Promise.resolve(null);
    var want = limit ? Math.min(16, limit - pos) : 16;
    if (want < 8) return Promise.resolve(null);
    return read(pos, want).then(function (b) {
      if (!b || b.length < 8) return null;
      var size = u32(b, 0), type = ascii(b, 4, 4), hdr = 8;
      if (size === 1) {
        if (b.length < 16) return null;
        size = u64(b, 8);
        hdr = 16;
      } else if (size === 0) {
        size = limit ? (limit - pos) : 0;
      }
      if (!size || size < hdr) return null;
      var end = pos + size;
      if (limit && end > limit + 16) end = limit;
      return { start: pos, dataStart: pos + hdr, end: end, size: end - pos, type: type, hdr: hdr };
    });
  }

  /* Percorre caixas-filhas em [start, end) usando leitura sob demanda (não carrega mdat/stbl grandes) */
  function walkBoxes(read, start, end, maxCount, fn) {
    var pos = start, n = 0;
    function step() {
      if (pos + 8 > end || n++ >= maxCount) return Promise.resolve();
      return readBoxAt(read, pos, end).then(function (box) {
        if (!box || box.end <= pos) return;
        pos = box.end;
        return Promise.resolve(fn(box)).then(function (res) {
          if (res === false) return;
          return step();
        });
      });
    }
    return step();
  }

  /* Percorre caixas já carregadas em um Uint8Array */
  function iterMem(b, start, end, fn) {
    var p = start, lim = Math.min(end, b.length);
    while (p + 8 <= lim) {
      var size = u32(b, p), type = ascii(b, p + 4, 4), hdr = 8;
      if (size === 1) {
        if (p + 16 > lim) break;
        size = u64(b, p + 8);
        hdr = 16;
      } else if (size === 0) {
        size = lim - p;
      }
      if (!size || size < hdr || p + size > lim + 16) break;
      var boxEnd = Math.min(p + size, lim);
      if (fn(type, p + hdr, boxEnd) === false) break;
      p = boxEnd;
    }
  }

  /* Localiza o box 'moov': caminha do início (pulando mdat em 1 salto) e, se falhar
   * em arquivos > 4 GB com moov no final, faz varredura nos últimos 4 MB via offset negativo. */
  function findMoov(read, fileSize, info) {
    var found = null;
    var limit = fileSize || 1e15;
    return walkBoxes(read, 0, limit, 64, function (box) {
      if (box.type === 'moov') { found = box; return false; }
    }).catch(function (e) { if (info && !info.err) info.err = (e && e.message) || String(e); }).then(function () {
      if (found || !fileSize || fileSize < 1024) return found;
      var tailLen = Math.min(16 * 1048576, fileSize);
      var tailStart = fileSize - tailLen;
      return read(-tailLen, tailLen).then(function (buf) {
        if (!buf || buf.length < 24) return null;
        for (var i = 0; i + 20 <= buf.length; i++) {
          if (buf[i + 4] === 0x6D && buf[i + 5] === 0x6F && buf[i + 6] === 0x6F && buf[i + 7] === 0x76) {
            var sz = u32(buf, i), hdr = 8;
            if (sz === 1 && i + 16 <= buf.length) { sz = u64(buf, i + 8); hdr = 16; }
            if (sz >= 24 && i + sz <= buf.length + 16) {
              var ctype = ascii(buf, i + hdr + 4, 4);
              if (ctype === 'mvhd' || ctype === 'trak' || ctype === 'udta' || ctype === 'mvex' || ctype === 'iods') {
                return { start: tailStart + i, dataStart: tailStart + i + hdr, end: tailStart + i + sz, size: sz, type: 'moov', hdr: hdr };
              }
            }
          }
        }
        return null;
      }).catch(function () { return null; });
    });
  }

  function parseMvhd(b) {
    if (!b || b.length < 20) return { timescale: 1000, durationMs: 0 };
    var v = b[0], scale, dur;
    if (v === 1 && b.length >= 32) { scale = u32(b, 20); dur = u64(b, 24); }
    else { scale = u32(b, 12); dur = u32(b, 16); }
    var ms = (scale && dur && isFinite(dur)) ? Math.round((dur / scale) * 1000) : 0;
    return { timescale: scale || 1000, durationMs: ms };
  }

  function parseMdhd(b) {
    if (!b || b.length < 22) return { timescale: 1000, duration: 0, lang: '' };
    var v = b[0], scale, dur, lb;
    if (v === 1 && b.length >= 34) { scale = u32(b, 20); dur = u64(b, 24); lb = u16(b, 32); }
    else { scale = u32(b, 12); dur = u32(b, 16); lb = u16(b, 20); }
    var c1 = ((lb >> 10) & 0x1F) + 0x60;
    var c2 = ((lb >> 5) & 0x1F) + 0x60;
    var c3 = (lb & 0x1F) + 0x60;
    var lang = (c1 >= 0x61 && c1 <= 0x7A && c2 >= 0x61 && c2 <= 0x7A && c3 >= 0x61 && c3 <= 0x7A)
      ? String.fromCharCode(c1, c2, c3) : '';
    if (lang === 'und') lang = '';
    return { timescale: scale || 1000, duration: dur || 0, lang: lang };
  }

  function parseHdlr(b) {
    if (!b || b.length < 12) return { handler: '', name: '' };
    var handler = ascii(b, 8, 4);
    var name = '';
    if (b.length > 24) {
      var slice = b.subarray(24);
      if (slice.length > 1 && slice[0] === slice.length - 1) slice = slice.subarray(1);
      name = P.decodeBytes(slice, 'utf-8').replace(/\0+$/, '').trim();
      if (GENERIC_NAMES.test(name)) name = '';
    }
    return { handler: handler, name: name };
  }

  function parseElst(b, mvhdScale, mdhdScale) {
    if (!b || b.length < 8) return 0;
    var v = b[0], count = u32(b, 4), p = 8, offsetMs = 0;
    var maxE = Math.min(count, 4);
    for (var i = 0; i < maxE; i++) {
      var segDur, mediaTime;
      if (v === 1) {
        if (p + 20 > b.length) break;
        segDur = u64(b, p); mediaTime = i64(b, p + 8); p += 20;
      } else {
        if (p + 12 > b.length) break;
        segDur = u32(b, p); mediaTime = i32(b, p + 4); p += 12;
      }
      if (mediaTime === -1) {
        if (mvhdScale) offsetMs += (segDur / mvhdScale) * 1000;
      } else {
        if (mediaTime > 0 && mdhdScale) offsetMs -= (mediaTime / mdhdScale) * 1000;
        break;
      }
    }
    return Math.round(offsetMs);
  }

  function mapCodec(handler, fourcc) {
    var f = String(fourcc || '').toLowerCase();
    if (handler === 'vide') {
      if (f === 'hvc1' || f === 'hev1' || f === 'dvhe' || f === 'dvh1') return 'V_MPEGH/ISO/HEVC';
      if (f === 'avc1' || f === 'avc3') return 'V_MPEG4/ISO/AVC';
      if (f === 'av01') return 'V_AV1';
      if (f === 'vp09' || f === 'vp08') return 'V_VP9';
      return 'V_' + fourcc.toUpperCase();
    }
    if (handler === 'soun') {
      if (f === 'mp4a') return 'A_AAC';
      if (f === 'ac-3') return 'A_AC3';
      if (f === 'ec-3') return 'A_EAC3';
      if (f === 'dtsc' || f === 'dtsh' || f === 'dtse' || f === 'dtsl') return 'A_DTS';
      if (f === 'mlpa') return 'A_TRUEHD';
      if (f === 'opus') return 'A_OPUS';
      if (f === 'flac') return 'A_FLAC';
      return 'A_' + fourcc.toUpperCase();
    }
    if (f === 'mp4s') return 'S_VOBSUB';
    return 'S_TEXT/UTF8';
  }

  function parseStsdHead(b, handler) {
    var out = { fourcc: '', width: 0, height: 0, channels: 0, priv: null, dvProfile: 0 };
    if (!b || b.length < 16) return out;
    out.fourcc = ascii(b, 12, 4);
    var entryEnd = Math.min(8 + u32(b, 8), b.length);
    if (handler === 'vide' && b.length >= 44) {
      out.width = u16(b, 40);
      out.height = u16(b, 42);
      if (entryEnd > 94) {
        iterMem(b, 94, entryEnd, function (t, ds, de) {
          if ((t === 'dvcC' || t === 'dvvC' || t === 'dvwC') && de - ds > 3) out.dvProfile = b[ds + 2] >> 1;
          else if ((t === 'avcC' || t === 'hvcC') && de - ds >= 3 && !out.priv) out.priv = b.subarray(ds, Math.min(ds + 8, de));
        });
      }
    } else if (handler === 'soun' && b.length >= 34) {
      out.channels = u16(b, 32);
    }
    return out;
  }

  function parseSubStbl(stbl, timescale, editOffsetMs, codecHint) {
    var codec = codecHint || '';
    var stts = [], stsc = [], chunks = [], sizes = null, defSize = 0, sampleCount = 0;

    iterMem(stbl, 0, stbl.length, function (type, ds, de) {
      var b = stbl.subarray(ds, de);
      if (type === 'stsd' && b.length >= 16) {
        codec = ascii(b, 12, 4).toLowerCase();
      } else if (type === 'stts' && b.length >= 8) {
        var n = u32(b, 4);
        for (var i = 0; i < n && 8 + i * 8 + 8 <= b.length; i++) {
          stts.push({ c: u32(b, 8 + i * 8), d: u32(b, 12 + i * 8) });
        }
      } else if (type === 'stsc' && b.length >= 8) {
        var n2 = u32(b, 4);
        for (var j = 0; j < n2 && 8 + j * 12 + 12 <= b.length; j++) {
          stsc.push({ first: u32(b, 8 + j * 12), spc: u32(b, 12 + j * 12) });
        }
      } else if (type === 'stz2' && b.length >= 12) {
        // tamanhos compactos (4, 8 ou 16 bits por amostra)
        var fs = b[7], n5 = u32(b, 8);
        sizes = new Uint32Array(n5); defSize = 0;
        for (var q = 0; q < n5; q++) {
          if (fs === 16) sizes[q] = u16(b, 12 + q * 2);
          else if (fs === 8) sizes[q] = b[12 + q] || 0;
          else sizes[q] = ((b[12 + (q >> 1)] || 0) >> ((q & 1) ? 0 : 4)) & 15;
        }
        sampleCount = n5;
      } else if (type === 'stsz' && b.length >= 12) {
        defSize = u32(b, 4);
        sampleCount = u32(b, 8);
        if (!defSize) {
          var maxN = Math.min(sampleCount, Math.floor((b.length - 12) / 4));
          sizes = new Uint32Array(maxN);
          for (var k = 0; k < maxN; k++) sizes[k] = u32(b, 12 + k * 4);
          sampleCount = maxN;
        }
      } else if (type === 'stco' && b.length >= 8) {
        var n3 = Math.min(u32(b, 4), Math.floor((b.length - 8) / 4));
        for (var c = 0; c < n3; c++) chunks.push(u32(b, 8 + c * 4));
      } else if (type === 'co64' && b.length >= 8) {
        var n4 = Math.min(u32(b, 4), Math.floor((b.length - 8) / 8));
        for (var c2 = 0; c2 < n4; c2++) chunks.push(u64(b, 8 + c2 * 8));
      }
    });

    if (!TEXT_SUB_CODECS[codec] || !chunks.length || !stsc.length || !sampleCount) return { codec: codec, samples: [] };

    var minSize = (codec === 'tx3g' || codec === 'text') ? 2 : 0;
    var samples = [];
    var sIdx = 0, stscIdx = 0, sttsIdx = 0, sttsRem = stts.length ? stts[0].c : 0, dts = 0;

    function nextDelta() {
      while (sttsIdx < stts.length && sttsRem <= 0) {
        sttsIdx++;
        sttsRem = sttsIdx < stts.length ? stts[sttsIdx].c : 0;
      }
      if (sttsIdx >= stts.length) return 0;
      sttsRem--;
      return stts[sttsIdx].d;
    }

    for (var ch = 0; ch < chunks.length && sIdx < sampleCount; ch++) {
      while (stscIdx + 1 < stsc.length && (ch + 1) >= stsc[stscIdx + 1].first) stscIdx++;
      var spc = stsc[stscIdx].spc;
      var off = chunks[ch];
      for (var m = 0; m < spc && sIdx < sampleCount; m++, sIdx++) {
        var sz = defSize || sizes[sIdx];
        var delta = nextDelta();
        if (sz > minSize && sz < 131072) {
          var a = Math.round((dts / timescale) * 1000 + editOffsetMs);
          var bEnd = Math.round(((dts + delta) / timescale) * 1000 + editOffsetMs);
          if (bEnd <= a) bEnd = a + 3000;
          if (bEnd > 0) samples.push({ o: off, s: sz, a: Math.max(0, a), b: bEnd });
        }
        off += sz;
        dts += delta;
      }
    }
    return { codec: codec, samples: samples };
  }

  function inspectTrak(read, trakBox, mvhdScale, wantSubStbl) {
    var mdiaBox = null, edtsBox = null, udtaName = '', trackId = 0;
    return walkBoxes(read, trakBox.dataStart, trakBox.end, 32, function (b) {
      if (b.type === 'tkhd' && b.size <= 256) {
        return read(b.dataStart, b.end - b.dataStart).then(function (tb) { trackId = tb[0] === 1 ? u32(tb, 20) : u32(tb, 12); });
      }
      if (b.type === 'mdia') mdiaBox = b;
      else if (b.type === 'edts') edtsBox = b;
      else if (b.type === 'udta' && b.size <= 4096) {
        return read(b.dataStart, b.end - b.dataStart).then(function (ub) {
          iterMem(ub, 0, ub.length, function (t, ds, de) {
            if (t === 'name' && de > ds) udtaName = P.decodeBytes(ub.subarray(ds, de), 'utf-8').replace(/\0+$/, '').trim();
          });
        });
      }
    }).then(function () {
      if (!mdiaBox) return null;
      var mdhd = { timescale: 1000, duration: 0, lang: '' };
      var hdlr = { handler: '', name: '' };
      var minfBox = null;
      return walkBoxes(read, mdiaBox.dataStart, mdiaBox.end, 32, function (b) {
        if (b.type === 'mdhd' && b.size <= 128) {
          return read(b.dataStart, b.end - b.dataStart).then(function (buf) { mdhd = parseMdhd(buf); });
        } else if (b.type === 'hdlr' && b.size <= 512) {
          return read(b.dataStart, b.end - b.dataStart).then(function (buf) { hdlr = parseHdlr(buf); });
        } else if (b.type === 'minf') {
          minfBox = b;
        }
      }).then(function () {
        var h = hdlr.handler;
        if (!minfBox || (h !== 'vide' && h !== 'soun' && h !== 'sbtl' && h !== 'text' && h !== 'subt')) return { handler: h || '?', skip: true };
        var stblBox = null;
        return walkBoxes(read, minfBox.dataStart, minfBox.end, 16, function (b) {
          if (b.type === 'stbl') { stblBox = b; return false; }
        }).then(function () {
          if (!stblBox) return null;
          var isSub = h === 'sbtl' || h === 'text' || h === 'subt';
          var name = udtaName || hdlr.name || '';
          if (isSub && wantSubStbl && stblBox.size <= 4 * 1048576) {
            var elstP = Promise.resolve(0);
            if (edtsBox && edtsBox.size <= 4096) {
              elstP = read(edtsBox.dataStart, edtsBox.end - edtsBox.dataStart).then(function (eb) {
                var off = 0;
                iterMem(eb, 0, eb.length, function (t, ds, de) {
                  if (t === 'elst') off = parseElst(eb.subarray(ds, de), mvhdScale, mdhd.timescale);
                });
                return off;
              }).catch(function () { return 0; });
            }
            return Promise.all([read(stblBox.dataStart, stblBox.end - stblBox.dataStart), elstP]).then(function (r) {
              var parsed = parseSubStbl(r[0], mdhd.timescale, r[1], '');
              return {
                handler: h, isSub: true, codec: parsed.codec, lang: mdhd.lang, name: name,
                samples: parsed.samples, trackId: trackId, timescale: mdhd.timescale, editMs: r[1],
                track: { type: 17, codec: mapCodec(h, parsed.codec), lang: mdhd.lang, name: name, width: 0, height: 0, channels: 0, priv: null, dvProfile: 0 }
              };
            });
          }
          var stsdBox = null;
          return walkBoxes(read, stblBox.dataStart, stblBox.end, 16, function (b) {
            if (b.type === 'stsd') { stsdBox = b; return false; }
          }).then(function () {
            if (!stsdBox) return null;
            return read(stsdBox.dataStart, Math.min(384, stsdBox.end - stsdBox.dataStart)).then(function (sb) {
              var s = parseStsdHead(sb, h);
              var tType = h === 'vide' ? 1 : h === 'soun' ? 2 : 17;
              return {
                handler: h, isSub: isSub, codec: s.fourcc.toLowerCase(), lang: mdhd.lang, name: name, samples: null, trackId: trackId, timescale: mdhd.timescale, editMs: 0,
                track: {
                  type: tType, codec: mapCodec(h, s.fourcc), lang: mdhd.lang, name: name,
                  width: s.width, height: s.height, channels: s.channels, priv: s.priv, dvProfile: s.dvProfile
                }
              };
            });
          });
        });
      });
    }).catch(function () { return null; });
  }

  function readInfo(reader, fileSize, headBuf, wantSubStbl) {
    var info = { chapters: [], tracks: [], durationMs: 0, subTracks: [], fragmented: false, trex: {}, handlers: [], moovAt: null, err: '', modesTried: [], mode: '' };
    var read = sliceReader(reader, headBuf);
    return findMoov(read, fileSize, info).then(function (moov) {
      if (moov || !reader.altModes || !reader.setMode) return moov;
      // índice não encontrado: os dados lidos além de 2 GB podem ter vindo do lugar errado. Tenta outros jeitos de posicionar.
      var modes = reader.altModes.slice();
      var next = function () {
        if (!modes.length) { reader.setMode(null); return null; }
        var m = modes.shift();
        info.modesTried.push(m);
        reader.setMode(m);
        return findMoov(read, fileSize, info).then(function (mv) {
          if (mv) { info.mode = m; info.err = ''; return mv; }
          return next();
        }, function () { return next(); });
      };
      return next();
    }).then(function (moov) {
      if (!moov) return null;
      info.moovAt = moov.start;
      // índice inteiro na memória: uma leitura só (importante quando ele está no fim de arquivos enormes)
      if (moov.size > 64 * 1048576) return moov;
      return read(moov.start, moov.size).then(function (mb) {
        if (!mb || mb.length < moov.size) return moov;
        var base = read;
        read = function (o, l) {
          if (o >= moov.start && o + l <= moov.end) return Promise.resolve(mb.subarray(o - moov.start, o - moov.start + l));
          return base(o, l);
        };
        return moov;
      }, function () { return moov; });
    }).then(function (moov) {
      if (!moov) return info;
      var mvhd = { timescale: 1000, durationMs: 0 };
      var trakBoxes = [];
      return walkBoxes(read, moov.dataStart, moov.end, 256, function (b) {
        if (b.type === 'mvhd' && b.size <= 256) {
          return read(b.dataStart, b.end - b.dataStart).then(function (buf) { mvhd = parseMvhd(buf); });
        } else if (b.type === 'mvex' && b.size <= 65536) {
          info.fragmented = true;
          return read(b.dataStart, b.end - b.dataStart).then(function (xb) {
            iterMem(xb, 0, xb.length, function (t, ds, de) {
              if (t === 'trex' && de - ds >= 24) info.trex[u32(xb, ds + 4)] = { dur: u32(xb, ds + 12), size: u32(xb, ds + 16) };
            });
          });
        } else if (b.type === 'trak') {
          trakBoxes.push(b);
        }
      }).then(function () {
        info.durationMs = mvhd.durationMs;
        var idx = 0;
        function nextTrak() {
          if (idx >= trakBoxes.length) return Promise.resolve(info);
          var tb = trakBoxes[idx++];
          return inspectTrak(read, tb, mvhd.timescale, !!wantSubStbl).then(function (res) {
            info.handlers.push(res ? res.handler + (res.codec ? '/' + res.codec : '') + (res.isSub && res.samples ? '(' + res.samples.length + ')' : '') : '?');
            if (res && res.track) {
              info.tracks.push(res.track);
              var hasSamples = !!(res.samples && res.samples.length);
              if (res.isSub && TEXT_SUB_CODECS[res.codec] && (!wantSubStbl || hasSamples || info.fragmented)) {
                info.subTracks.push({ codec: res.codec, lang: res.lang, name: res.name, samples: res.samples || [],
                  trackId: res.trackId, timescale: res.timescale || 1000, editMs: res.editMs || 0, fragmented: info.fragmented && !hasSamples });
              }
            }
            return nextTrak();
          });
        }
        return nextTrak();
      });
    }).catch(function (e) { info.err = (e && e.message) || String(e); return info; });
  }

  /* MP4 fragmentado (comum em WEB-DL): as falas ficam nos fragmentos (moof/traf/trun), não no moov */
  function parseMoof(mb, hdr, moofStart, byId, trex) {
    iterMem(mb, hdr, mb.length, function (type, ds, de) {
      if (type !== 'traf') return;
      var tf = null, baseTime = null, truns = [];
      iterMem(mb, ds, de, function (t, a, b) {
        if (t === 'tfhd' && b - a >= 8) {
          var fl = (mb[a + 1] << 16) | (mb[a + 2] << 8) | mb[a + 3], p = a + 8;
          tf = { id: u32(mb, a + 4) };
          if (fl & 1) { tf.base = u64(mb, p); p += 8; }
          if (fl & 2) p += 4;
          if (fl & 8) { tf.dur = u32(mb, p); p += 4; }
          if (fl & 0x10) { tf.size = u32(mb, p); p += 4; }
        } else if (t === 'tfdt' && b - a >= 8) {
          baseTime = mb[a] === 1 ? u64(mb, a + 4) : u32(mb, a + 4);
        } else if (t === 'trun') truns.push([a, b]);
      });
      if (!tf || !byId[tf.id]) return;
      var tr = byId[tf.id], defs = trex[tf.id] || {};
      var defDur = tf.dur != null ? tf.dur : (defs.dur || 0), defSize = tf.size != null ? tf.size : (defs.size || 0);
      var dts = baseTime != null ? baseTime : tr._dts;
      var base = tf.base != null ? tf.base : moofStart;
      var off = null, minSize = (tr.codec === 'tx3g' || tr.codec === 'text') ? 2 : 8;
      truns.forEach(function (r) {
        var a = r[0], b = r[1];
        var fl = (mb[a + 1] << 16) | (mb[a + 2] << 8) | mb[a + 3], cnt = u32(mb, a + 4), p = a + 8;
        if (fl & 1) { off = base + i32(mb, p); p += 4; } else if (off === null) off = base;
        if (fl & 4) p += 4;
        for (var i = 0; i < cnt && p <= b; i++) {
          var d = defDur, sz = defSize, cto = 0;
          if (fl & 0x100) { d = u32(mb, p); p += 4; }
          if (fl & 0x200) { sz = u32(mb, p); p += 4; }
          if (fl & 0x400) p += 4;
          if (fl & 0x800) { cto = i32(mb, p); p += 4; }
          if (sz > minSize && sz < 2097152) {
            var aMs = Math.round(((dts + cto) / tr.timescale) * 1000 + tr.editMs);
            var bMs = Math.round(((dts + cto + d) / tr.timescale) * 1000 + tr.editMs);
            if (bMs <= aMs) bMs = aMs + 3000;
            tr.samples.push({ o: off, s: sz, a: Math.max(0, aMs), b: bMs });
          }
          off += sz; dts += d;
        }
      });
      tr._dts = dts;
    });
  }
  function scanFragments(read, fileSize, tracks, trex, opts) {
    var byId = {};
    tracks.forEach(function (t) { byId[t.trackId] = t; t.samples = []; t._dts = 0; });
    var pos = 0, n = 0, lastProg = 0;
    return new Promise(function (resolve) {
      function step() {
        if ((opts.cancelled && opts.cancelled()) || pos + 8 > fileSize || n++ > 300000) return resolve();
        readBoxAt(read, pos, fileSize).then(function (box) {
          if (!box || box.end <= pos) return resolve();
          pos = box.end;
          if (opts.onProgress && Date.now() - lastProg > 400) { lastProg = Date.now(); opts.onProgress(pos / fileSize); }
          if (box.type === 'moof' && box.size <= 8 * 1048576) {
            return read(box.start, box.size).then(function (mb) { parseMoof(mb, box.hdr, box.start, byId, trex); step(); });
          }
          step();
        }).catch(function () { resolve(); });
      }
      step();
    });
  }

  function readSubTracks(reader, fileSize, headBuf, opts) {
    opts = opts || {};
    return readInfo(reader, fileSize, headBuf, true).then(function (info) {
      var subs = info.subTracks || [];
      subs.info = info;
      var need = subs.filter(function (t) { return t.fragmented; });
      if (!need.length) return subs;
      if (!opts.scanFragments) return subs; // quem chamou decide (t.fragmented = precisa varrer o arquivo)
      return scanFragments(sliceReader(reader, headBuf), fileSize, need, info.trex, opts).then(function () {
        need.forEach(function (t) { t.fragmented = false; });
        var ok = subs.filter(function (t) { return t.samples.length; });
        ok.info = info;
        return ok;
      });
    });
  }

  function decodeTx3g(bytes) {
    if (!bytes || bytes.length < 2) return '';
    var textLen = (bytes[0] << 8) | bytes[1];
    if (!textLen) return '';
    var textEnd = Math.min(2 + textLen, bytes.length);
    var text = P.decodeBytes(bytes.subarray(2, textEnd), 'auto');
    if (!text || !text.trim()) return '';

    if (textEnd + 10 <= bytes.length) {
      var spans = [];
      iterMem(bytes, textEnd, bytes.length, function (type, ds, de) {
        if (type !== 'styl' || de - ds < 2) return;
        var n = u16(bytes, ds), p = ds + 2;
        for (var i = 0; i < n && p + 12 <= de; i++, p += 12) {
          var s = u16(bytes, p), e = u16(bytes, p + 2), flags = bytes[p + 6];
          if (flags & 7 && s < e && e <= text.length) spans.push({ s: s, e: e, f: flags });
        }
      });
      if (spans.length) {
        spans.sort(function (a, b) { return b.s - a.s; });
        var lastStart = text.length + 1;
        spans.forEach(function (sp) {
          if (sp.e > lastStart) return;
          lastStart = sp.s;
          var pre = (sp.f & 1 ? '<b>' : '') + (sp.f & 2 ? '<i>' : '') + (sp.f & 4 ? '<u>' : '');
          var suf = (sp.f & 4 ? '</u>' : '') + (sp.f & 2 ? '</i>' : '') + (sp.f & 1 ? '</b>' : '');
          text = text.slice(0, sp.s) + pre + text.slice(sp.s, sp.e) + suf + text.slice(sp.e);
        });
      }
    }
    return P.subs.cleanHtml(text);
  }

  function decodeWvtt(bytes) {
    var parts = [];
    iterMem(bytes, 0, bytes.length, function (type, ds, de) {
      if (type !== 'vttc') return;
      iterMem(bytes, ds, de, function (t2, d2, e2) {
        if (t2 === 'payl' && e2 > d2) {
          var txt = P.decodeBytes(bytes.subarray(d2, e2), 'utf-8').replace(/<\/?(c|v|lang|ruby|rt)[^>]*>/g, '');
          if (txt.trim()) parts.push(txt);
        }
      });
    });
    return parts.length ? P.subs.cleanHtml(parts.join('\n')) : '';
  }

  function ttTime(v, tick, frame) {
    if (!v) return null;
    v = String(v).trim();
    var m = /^(\d+):(\d+):(\d+)(?:([.,]\d+)|:(\d+))?$/.exec(v);
    if (m) return ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 +
      (m[4] ? Math.round(parseFloat('0' + m[4].replace(',', '.')) * 1000) : m[5] ? Math.round(+m[5] * 1000 / (frame || 30)) : 0);
    m = /^([\d.]+)(h|m|s|ms|f|t)$/.exec(v);
    if (m) {
      var x = parseFloat(m[1]);
      return Math.round(m[2] === 'h' ? x * 3600000 : m[2] === 'm' ? x * 60000 : m[2] === 's' ? x * 1000 : m[2] === 'ms' ? x : m[2] === 'f' ? x * 1000 / (frame || 30) : x * 1000 / (tick || 10000000));
    }
    return null;
  }
  /* TTML (stpp): cada amostra traz várias falas com begin/end próprios */
  function decodeStpp(bytes) {
    var xml = P.decodeBytes(bytes, 'utf-8');
    var tr = /tickRate="(\d+)"/.exec(xml), fr = /frameRate="(\d+)"/.exec(xml);
    var tick = tr ? +tr[1] : 0, frame = fr ? +fr[1] : 0;
    var out = [], re = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi, m;
    while ((m = re.exec(xml))) {
      var body = m[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/[ \t]*\n[ \t]*/g, '\n').trim();
      if (!body) continue;
      var b = /\bbegin="([^"]+)"/.exec(m[1]), e = /\bend="([^"]+)"/.exec(m[1]), d = /\bdur="([^"]+)"/.exec(m[1]);
      var st = b ? ttTime(b[1], tick, frame) : null;
      var en = e ? ttTime(e[1], tick, frame) : (st != null && d ? st + ttTime(d[1], tick, frame) : null);
      out.push({ start: st, end: en, html: P.subs.cleanHtml(body) });
    }
    return out;
  }

  function decodeSample(codec, bytes) {
    if (codec === 'wvtt') return decodeWvtt(bytes);
    if (codec === 'stpp') return decodeStpp(bytes);
    return decodeTx3g(bytes);
  }

  function decodeInto(out, codec, bytes, it) {
    var res = decodeSample(codec, bytes);
    if (Array.isArray(res)) {
      res.forEach(function (c) {
        var a = c.start, z = c.end;
        if (a == null) { a = it.a; z = it.b; }
        else if (a < it.a - 1500 && a + it.a <= it.b + 1500) { a += it.a; z = z != null ? z + it.a : it.b; }
        if (z == null || z <= a) z = a + 3000;
        out.push({ start: a, end: z, html: c.html, top: false });
      });
    } else if (res) out.push({ start: it.a, end: it.b, html: res, top: false });
  }
  function finishCues(cues) {
    cues.sort(function (a, b) { return a.start - b.start; });
    var out = [];
    cues.forEach(function (c) {
      for (var k = out.length - 1; k >= 0 && k > out.length - 6; k--) {
        var o = out[k];
        if (o.html === c.html && c.start <= o.end + 60) { if (c.end > o.end) o.end = c.end; return; }
      }
      out.push(c);
    });
    return out;
  }

  /* Todas as faixas numa passada só, do começo ao fim do arquivo (necessário quando a TV
   * só consegue ler arquivos enormes em sequência). Devolve uma lista de falas por faixa. */
  function extractAll(session, tracks, opts) {
    opts = opts || {};
    var all = [];
    tracks.forEach(function (t, ti) { (t.samples || []).forEach(function (sm) { all.push({ o: sm.o, s: sm.s, a: sm.a, b: sm.b, ti: ti }); }); });
    all.sort(function (x, y) { return x.o - y.o; });
    var groups = [], cur = null;
    all.forEach(function (sm) {
      if (!cur || (sm.o + sm.s) - cur.o > 262144) { cur = { o: sm.o, end: sm.o + sm.s, items: [sm] }; groups.push(cur); }
      else { if (sm.o + sm.s > cur.end) cur.end = sm.o + sm.s; cur.items.push(sm); }
    });
    var outs = tracks.map(function () { return []; });
    var gi = 0, last = 0;
    return new Promise(function (resolve, reject) {
      function next() {
        if (gi >= groups.length || (opts.cancelled && opts.cancelled())) return resolve(outs.map(finishCues));
        var g = groups[gi++];
        session.read(g.o, g.end - g.o).then(function (buf) {
          if (buf && buf.length) {
            g.items.forEach(function (it) {
              var rel = it.o - g.o;
              if (rel >= 0 && rel + it.s <= buf.length) decodeInto(outs[it.ti], tracks[it.ti].codec, buf.subarray(rel, rel + it.s), it);
            });
          }
          if (opts.onProgress) opts.onProgress(gi / groups.length);
          if (opts.onPartial && Date.now() - last > 4000) { last = Date.now(); try { opts.onPartial(outs.map(function (o) { return finishCues(o.slice()); })); } catch (e) { } }
          next();
        }, function (e) {
          if (opts.strict) return reject(e);
          next();
        });
      }
      next();
    });
  }

  /* Extrai as falas lendo só as amostras de legenda (espalhadas pelo arquivo).
   * Começa perto do ponto atual do vídeo e entrega resultados parciais (opts.onPartial),
   * para a legenda aparecer em poucos segundos mesmo em filmes 4K grandes no USB 2.0. */
  function extractSubCues(openSession, track, opts) {
    opts = opts || {};
    var samples = (track && track.samples ? track.samples : []).slice().sort(function (a, b) { return a.o - b.o; });
    if (!samples.length) return Promise.resolve([]);

    var groups = [];
    var cur = null;
    for (var i = 0; i < samples.length; i++) {
      var sm = samples[i];
      if (!cur || (sm.o + sm.s) - cur.o > 65536) {
        cur = { o: sm.o, end: sm.o + sm.s, items: [sm], a: sm.a };
        groups.push(cur);
      } else {
        if (sm.o + sm.s > cur.end) cur.end = sm.o + sm.s;
        if (sm.a < cur.a) cur.a = sm.a;
        cur.items.push(sm);
      }
    }
    // ordem de leitura: a partir do tempo atual (um pouco antes), depois o começo
    var startMs = Math.max(0, (opts.startMs || 0) - 20000);
    var k = 0;
    while (k < groups.length && groups[k].a < startMs) k++;
    var order = groups.slice(k).concat(groups.slice(0, k));

    var session = openSession();
    var cues = [];
    var gi = 0, lastPartial = Date.now(), partialCount = 0;

    function partial(force) {
      if (!opts.onPartial) return;
      if (!force && Date.now() - lastPartial < (partialCount < 2 ? 400 : 2500)) return;
      lastPartial = Date.now(); partialCount++;
      try { opts.onPartial(cues.slice().sort(function (a, b) { return a.start - b.start; })); } catch (e) { }
    }

    function nextGroup() {
      if (gi >= order.length) return Promise.resolve();
      if (opts.cancelled && opts.cancelled()) return Promise.resolve();
      var g = order[gi++];
      return session.read(g.o, g.end - g.o).then(function (buf) {
        if (buf && buf.length) {
          for (var j = 0; j < g.items.length; j++) {
            var it = g.items[j], rel = it.o - g.o;
            if (rel >= 0 && rel + it.s <= buf.length) {
              var res = decodeSample(track.codec, buf.subarray(rel, rel + it.s));
              if (Array.isArray(res)) {
                res.forEach(function (c) {
                  var a = c.start, z = c.end;
                  if (a == null) { a = it.a; z = it.b; }
                  else if (a < it.a - 1500 && a + it.a <= it.b + 1500) { a += it.a; z = z != null ? z + it.a : it.b; } // tempos relativos à amostra
                  if (z == null || z <= a) z = a + 3000;
                  cues.push({ start: a, end: z, html: c.html, top: false });
                });
              } else if (res) cues.push({ start: it.a, end: it.b, html: res, top: false });
            }
          }
        }
        partial(false);
        if (opts.onProgress) opts.onProgress(gi / order.length);
        return nextGroup();
      }, function () { return nextGroup(); });
    }

    return nextGroup().then(function () {
      session.close();
      cues.sort(function (a, b) { return a.start - b.start; });
      // fragmentos podem repetir a mesma fala (CMAF): junta duplicadas/continuações
      var out = [];
      cues.forEach(function (c) {
        for (var k = out.length - 1; k >= 0 && k > out.length - 6; k--) {
          var o = out[k];
          if (o.html === c.html && c.start <= o.end + 60) { if (c.end > o.end) o.end = c.end; return; }
        }
        out.push(c);
      });
      return out;
    }, function (e) {
      session.close();
      throw e;
    });
  }

  P.mp4 = {
    readInfo: readInfo,
    readSubTracks: readSubTracks,
    extractSubCues: extractSubCues,
    extractAll: extractAll,
    isMp4: function (name) { return /\.(mp4|m4v|mov)$/i.test(String(name || '')); }
  };
})();
