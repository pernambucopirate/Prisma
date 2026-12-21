/* Prisma Player — what this TV can do, and adapting the screen to it.
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Samsung Smart TVs run Tizen 2.3 (2015) up to Tizen 9+ (2025). The video decoders, the panel
 * (Full HD, 4K, 8K), HDR support and the web engine change a lot between them, so the app asks the
 * TV instead of assuming one model. Everything below falls back to safe values on any error. */
(function () {
  'use strict';
  P.i18n = window.PRISMA_I18N;

  var tv = P.tv = { model: '', firmware: '', tizen: '', year: 0, uhd: false, hdr: false, eightK: false };
  try { tv.model = webapis.productinfo.getRealModel() || webapis.productinfo.getModel(); } catch (e) { }
  try { tv.firmware = webapis.productinfo.getFirmware(); } catch (e) { }
  try { tv.uhd = !!webapis.productinfo.isUdPanelSupported(); } catch (e) { }
  try { tv.eightK = !!webapis.productinfo.is8KPanelSupported(); } catch (e) { }
  try { tv.hdr = !!webapis.avinfo.isHdrTvSupport(); } catch (e) { tv.hdr = /^(QN|QE|QA|Q[0-9])/i.test(tv.model); }
  try { tv.tizen = tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version'); } catch (e) { }

  /* Tizen version → model year (Samsung ships one Tizen version per year) */
  var YEARS = { '2.3': 2015, '2.4': 2016, '3.0': 2017, '4.0': 2018, '5.0': 2019, '5.5': 2020, '6.0': 2021, '6.5': 2022, '7.0': 2023, '8.0': 2024, '9.0': 2025 };
  var mv = String(tv.tizen || '').match(/^(\d+)\.(\d+)/);
  if (mv) {
    tv.year = YEARS[mv[1] + '.' + mv[2]] || (+mv[1] >= 10 ? 2016 + +mv[1] : +mv[1] >= 9 ? 2025 : 0);
  }
  /* model letter (UN55**R**U7100 = 2019, QN55Q60**T** = 2020…) when the version is unknown */
  if (!tv.year && tv.model) {
    var mu = String(tv.model).toUpperCase();
    var ml = mu.match(/^(?:QN|QE|QA|GQ)\d{2}[A-Z]{1,2}\d{2,3}([A-Z])/) || mu.match(/^(?:UN|UE|UA|GU)\d{2}([A-Z])/);
    var LET = { J: 2015, K: 2016, M: 2017, N: 2018, R: 2019, T: 2020, A: 2021, B: 2022, C: 2023, D: 2024, E: 2025, F: 2026 };
    if (ml && LET[ml[1]]) tv.year = LET[ml[1]];
  }

  if (!P.isTizen) {
    tv.model = T("Navegador (teste)"); tv.uhd = true; tv.hdr = true; tv.year = 2020;
  }
  var y = tv.year || 2018; // desconhecido: supõe um aparelho médio

  /* video and audio the hardware decodes */
  tv.caps = {
    hevc: true,                    // all Tizen TVs
    vp9: y >= 2016,
    av1: y >= 2020,
    hdr10: tv.hdr,
    hdr10plus: tv.hdr && y >= 2018,
    hlg: tv.hdr && y >= 2017,
    dts: y <= 2017,                // Samsung removed DTS from 2018 models
    truehd: false,
    maxWidth: tv.eightK ? 7680 : tv.uhd ? 3840 : 1920
  };
  tv.panel = tv.eightK ? '8K' : tv.uhd ? '4K' : 'Full HD';

  /* regex of audio codecs the TV cannot play (used to choose tracks and ask Jellyfin to convert) */
  tv.badAudio = tv.caps.dts ? /\b(truehd|mlp)\b/i : /\b(dts|dca|dtshd|dts-hd|truehd|mlp)\b/i;
  tv.badAudioStart = tv.caps.dts ? /^(truehd|mlp)/i : /^(dts|dca|truehd|mlp|dtshd)/i;

  /* Is this video stream playable here? -> '' or the reason (short) */
  tv.videoProblem = function (codec, width, bitDepth, range) {
    var c = String(codec || '').toLowerCase();
    if (/avc|h264/.test(c) && (bitDepth || 8) > 8) return 'H.264 10-bit';
    if (/av1|av01/.test(c) && !tv.caps.av1) return 'AV1';
    if (/vp9|vp09/.test(c) && !tv.caps.vp9) return 'VP9';
    if ((width || 0) > tv.caps.maxWidth + 64) return width > 4096 ? '8K' : '4K';
    if (range === 'DOVI') return 'Dolby Vision 5';
    return '';
  };

  /* ---------- CSS without custom properties (Tizen 2.3/2.4/3.0) ---------- */
  P.cssVars = !!(window.CSS && CSS.supports && CSS.supports('--a', '0'));
  var gridOk = !!(window.CSS && CSS.supports && CSS.supports('display', 'grid'));
  if (!P.cssVars || !gridOk) {
    var link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = 'css/legacy.css';
    document.head.appendChild(link);
    document.documentElement.className += ' legacy-css';
  }

  /* ---------- Screen ----------
   * The interface is drawn for 1920×1080. Almost every Tizen TV gives web apps a 1920×1080 page,
   * even on 4K/8K panels; a few 2015–2016 models and some projectors use 1280×720. In that case
   * the whole interface is scaled so nothing is cut at the edges. */
  function fit() {
    var w = window.innerWidth || document.documentElement.clientWidth || 1920;
    var h = window.innerHeight || document.documentElement.clientHeight || 1080;
    var s = Math.min(w / 1920, h / 1080);
    var app = document.body;
    if (!app) return;
    if (s > 0 && Math.abs(s - 1) > 0.02) { app.style.zoom = s; tv.uiScale = s; }
    else { app.style.zoom = ''; tv.uiScale = 1; }
  }
  tv.uiScale = 1;
  fit();
  window.addEventListener('resize', fit);
})();
