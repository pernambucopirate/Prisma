/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Player: OSD, controle remoto, faixas, legendas, retomada, próximo episódio. */
(function () {
  'use strict';
  var S = P.settings;
  var UNSUPPORTED_AUDIO = P.tv.badAudio;

  /* ---------------- Histórico / retomada ---------------- */
  var history = P.store.get('history', {});
  function sameFileKey(h) {
    if (!h || !h.ref || h.ref.source !== 'usb') return '';
    var name = String(h.ref.path || '').split('/').pop();
    return name ? 'usbfile:' + name.toLowerCase() : '';
  }
  P.history = {
    get: function (id) { return history[id] || null; },
    list: function () {
      var seen = {};
      return Object.keys(history).map(function (k) { return history[k]; })
        .filter(function (h) { return h.pos > 0 && !h.done; })
        .sort(function (a, b) { return b.ts - a.ts; })
        .filter(function (h) {
          // o mesmo arquivo de pendrive pode ter sido salvo com caminhos diferentes (sda1/sdb1): mostra só o mais recente
          var k = sameFileKey(h) || h.id;
          if (seen[k]) return false; seen[k] = 1; return true;
        }).slice(0, 30);
    },
    save: function (item, pos, dur, extra) {
      if (!item || !item.id || !dur) return;
      var done = pos / dur > 0.93 || dur - pos < 90000;
      var h = history[item.id] || {};
      h.id = item.id; h.title = item.title; h.subtitle = item.subtitle || ''; h.poster = item.poster || '';
      h.ref = item.ref || null; h.pos = done ? 0 : pos; h.dur = dur; h.done = done; h.ts = Date.now();
      if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      history[item.id] = h;
      // apaga entradas antigas do mesmo arquivo salvas com outro caminho
      var sk = sameFileKey(h);
      if (sk) Object.keys(history).forEach(function (k) { if (k !== item.id && sameFileKey(history[k]) === sk) delete history[k]; });
      // limita tamanho
      var keys = Object.keys(history);
      if (keys.length > 300) {
        keys.sort(function (a, b) { return history[a].ts - history[b].ts; }).slice(0, keys.length - 300).forEach(function (k) { delete history[k]; });
      }
      P.store.set('history', history);
    },
    patch: function (item, extra) {
      if (!item || !item.id) return;
      var h = history[item.id] || { id: item.id, title: item.title, subtitle: item.subtitle || '', poster: item.poster || '', ref: item.ref || null, pos: 0, dur: 0, ts: Date.now() };
      Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      history[item.id] = h;
      P.store.set('history', history);
    },
    remove: function (id) { delete history[id]; P.store.set('history', history); },
    clear: function () { history = {}; P.store.set('history', history); }
  };

  /* ---------------- Estado ---------------- */
  var engine = null;
  var ui = {};
  var st = {
    active: false, queue: [], index: 0, item: null,
    duration: 0, lastTime: 0, lastTs: 0, playing: false, buffering: false,
    sub: { mode: 'off', index: -1 },
    sync: { offset: 0, scale: 1, points: [], auto: '' }, syncMap: {}, syncKey: '', embLog: [], qs: null,
    scrub: null, scrubTimer: null, scrubCount: 0, scrubLastTs: 0,
    trick: 0, trickTimer: null,
    osdTimer: null, saveTimer: null, progressTimer: null,
    nextTimer: null, nextLeft: 0,
    panel: null, ended: false, startedAt: 0, autoSelected: false
  };
  var renderer = null;

  function $(id) { return document.getElementById(id); }

  function setScreenSaver(on) {
    try {
      var ac = webapis.appcommon;
      ac.setScreenSaver(on ? ac.AppCommonScreenSaverState.SCREEN_SAVER_ON : ac.AppCommonScreenSaverState.SCREEN_SAVER_OFF);
    } catch (e) { }
  }

  function estTime() {
    if (st.scrub !== null) return st.scrub;
    if (!st.playing || st.buffering) return st.lastTime;
    var d = performance.now() - st.lastTs;
    return st.lastTime + Math.min(d, 2000) * (st.trick > 0 && engine.speed > 1 ? engine.speed : 1);
  }

  /* relógio das legendas externas: 10x por segundo basta e quase não pesa na TV */
  function subTick() {
    if (st.active && renderer && renderer.external) renderer.tick(estTime());
  }

  /* ---------- Indicador de carregamento ----------
   * Só aparece se o carregamento durar mais de 700 ms, e some assim que o tempo
   * do vídeo voltar a andar, ao pausar ou quando o vídeo fica pronto — o AVPlay
   * nem sempre avisa o fim do buffer (principalmente em arquivos locais). */
  function spinner(on, immediate) {
    clearTimeout(st.spinTimer);
    if (!on) { ui.buffer.classList.add('hidden'); ui.bufferPct.textContent = ''; return; }
    if (immediate) { ui.buffer.classList.remove('hidden'); return; }
    st.spinTimer = setTimeout(function () {
      if (st.buffering && st.playing) ui.buffer.classList.remove('hidden');
    }, 700);
  }
  function bufferingDone() {
    st.buffering = false;
    st.lastTs = performance.now();
    spinner(false);
  }

  /* ---------------- Montagem do OSD ---------------- */
  function buildOsd() {
    ui.layer = $('player-ui'); ui.osd = $('osd'); ui.panel = $('panel'); ui.next = $('next-up');
    ui.fill = $('progress-fill'); ui.target = $('progress-target'); ui.knob = $('progress-knob');
    ui.cur = $('osd-cur'); ui.dur = $('osd-dur'); ui.ends = $('osd-ends'); ui.state = $('osd-state');
    ui.title = $('osd-title'); ui.sub = $('osd-sub'); ui.clock = $('osd-clock'); ui.badges = $('osd-badges');
    ui.preview = $('seek-preview'); ui.buffer = $('buffering'); ui.bufferPct = $('buffer-pct');
    ui.progress = $('progress');
    ui.qs = $('quick-sync');
    ui.ticks = $('progress-ticks'); ui.skip = $('skip-btn'); ui.sleepWarn = $('sleep-warn'); ui.sleepBadge = $('osd-sleep');
    ui.preview.innerHTML = '<div class="pv-thumb"></div><div class="pv-time"></div><div class="pv-chap"></div>';
    ui.thumb = ui.preview.querySelector('.pv-thumb'); ui.pvTime = ui.preview.querySelector('.pv-time'); ui.pvChap = ui.preview.querySelector('.pv-chap');
    ui.skip._activate = function () { skipSegment(); };
    ui.progress.appendChild(ui.preview);
    renderer = new P.subs.Renderer($('subs-layer'));
    P.subs.applyStyle($('subs-layer'));
    S.onChange(function (k) { if (k === '*' || String(k).indexOf('sub') === 0) P.subs.applyStyle($('subs-layer')); });

    var btns = [
      ['prev', 'prev', T("Anterior"), function () { playIndex(st.index - 1); }],
      ['back', 'back10', '-' + S.get('seekStep') + 's', function () { jump(-S.get('seekStep') * 1000); }],
      ['pp', 'pause', T("Pausar"), togglePause],
      ['fwd', 'fwd10', '+' + S.get('seekStep') + 's', function () { jump(S.get('seekStep') * 1000); }],
      ['next', 'next', T("Próximo"), function () { playIndex(st.index + 1); }],
      ['subs', 'cc', T("Legendas"), function () { openSubsPanel(); }],
      ['audio', 'audio', T("Áudio"), function () { openAudioPanel(); }],
      ['chapters', 'list', T("Capítulos"), function () { openChaptersPanel(); }],
      ['screen', 'screen', T("Tela e imagem"), function () { openScreenPanel(); }],
      ['timer', 'moon', T("Timer"), function () { openSleepPanel(); }],
      ['info', 'info', T("Informações"), function () { openInfoPanel(); }],
      ['stop', 'stop', T("Parar"), function () { stop(); }]
    ];
    var box = $('osd-buttons');
    btns.forEach(function (b) {
      var el = P.el('div.osd-btn.focusable', { data: { btn: b[0] } });
      el.innerHTML = P.icon(b[1]) + '<span class="osd-btn-label">' + b[2] + '</span>';
      el._activate = b[3];
      box.appendChild(el);
      ui['btn_' + b[0]] = el;
    });
    ui.progress._onKey = function (name) {
      if (name === 'Left' || name === 'Right') { scrubStep(name === 'Left' ? -1 : 1); return true; }
      if (name === 'Enter') { if (st.scrub !== null) commitScrub(); else togglePause(); return true; }
      return false;
    };
  }

  function setPPIcon() {
    if (!ui.btn_pp) return;
    var paused = !st.playing;
    ui.btn_pp.innerHTML = P.icon(paused ? 'play' : 'pause') + '<span class="osd-btn-label">' + (paused ? T("Reproduzir") : T("Pausar")) + '</span>';
    ui.state.textContent = st.trick ? (st.trick > 0 ? '▶▶ ' : '◀◀ ') + Math.abs(st.trick) + 'x' : (paused ? T("Pausado") : '');
  }

  function updateProgress() {
    var d = st.duration || engine.duration() || 0;
    if (d && !st.duration) st.duration = d;
    var t = st.scrub !== null ? st.scrub : estTime();
    var pct = d ? Math.min(100, t / d * 100) : 0;
    var realPct = d ? Math.min(100, estTimeReal() / d * 100) : 0;
    ui.fill.style.width = realPct + '%';
    ui.knob.style.left = pct + '%';
    ui.target.style.width = st.scrub !== null ? pct + '%' : '0';
    ui.target.style.display = st.scrub !== null ? 'block' : 'none';
    ui.cur.textContent = P.fmtTime(t);
    ui.dur.textContent = d ? '-' + P.fmtTime(d - t) + ' / ' + P.fmtTime(d) : '--:--';
    if (d) {
      var cch = st.chapters && st.chapters.length > 1 ? chapterAt(t) : null;
      ui.ends.textContent = T("Termina às {0}{1}", P.fmtClock(new Date(Date.now() + (d - t))), cch ? '   ·   ' + cch.title : '');
    }
    sleepBadge();
    ui.clock.textContent = S.get('showClockInOsd') ? P.fmtClock() : '';
    if (st.scrub !== null) {
      ui.preview.classList.remove('hidden');
      renderThumb(st.scrub);
      ui.pvTime.textContent = P.fmtTime(st.scrub) + '  (' + (st.scrub >= estTimeReal() ? '+' : '-') + P.fmtTime(Math.abs(st.scrub - estTimeReal())) + ')';
      var pch = chapterAt(st.scrub);
      ui.pvChap.textContent = pch && st.chapters.length > 1 ? pch.title : '';
      var pw = ui.progress.offsetWidth || 1;
      ui.preview.style.left = Math.max(175, Math.min(pw - 175, pw * pct / 100)) + 'px';
    } else ui.preview.classList.add('hidden');
  }
  function estTimeReal() { var s = st.scrub; st.scrub = null; var t = estTime(); st.scrub = s; return t; }

  /* ---------------- OSD ---------------- */
  function showOsd(focusEl) {
    var wasHidden = ui.osd.classList.contains('hidden');
    ui.osd.classList.remove('hidden');
    ui.layer.classList.add('osd-on');
    updateProgress();
    if (wasHidden && !st.panel) {
      if (P.nav.topRoot() !== ui.osd) P.nav.pushScope(ui.osd, focusEl || ui.btn_pp);
    } else if (focusEl) P.nav.focus(focusEl);
    clearInterval(st.progressTimer);
    st.progressTimer = setInterval(updateProgress, 250);
    armOsdTimer();
  }
  function armOsdTimer() {
    clearTimeout(st.osdTimer);
    if (!st.playing || st.panel || st.scrub !== null) return;
    st.osdTimer = setTimeout(hideOsd, S.get('osdTimeout') * 1000);
  }
  function hideOsd() {
    if (ui.osd.classList.contains('hidden')) return;
    ui.osd.classList.add('hidden');
    ui.layer.classList.remove('osd-on');
    clearInterval(st.progressTimer);
    if (P.nav.topRoot() === ui.osd) P.nav.popScope(ui.osd);
  }
  function osdVisible() { return !ui.osd.classList.contains('hidden'); }

  /* ---------------- Controles ---------------- */
  function togglePause() {
    stopTrick();
    if (st.playing) { engine.pause(); st.playing = false; st.pausedAt = Date.now(); spinner(false); setScreenSaver(true); reportProgress(true); }
    else {
      var away = st.pausedAt ? Date.now() - st.pausedAt : 0;
      st.pausedAt = 0;
      var rw = away > 120000 && S.get('smartResume') ? (away < 15 * 60000 ? 3000 : away < 3600000 ? 6000 : 10000) : 0;
      if (rw) { var t0 = Math.max(0, estTimeReal() - rw); seekTo(t0); P.toast(T("Voltando {0} s", Math.round(rw / 1000)), 1800); }
      engine.play(); st.playing = true; st.lastTs = performance.now(); setScreenSaver(false);
    }
    setPPIcon();
    showOsd();
  }
  function jump(delta) {
    stopTrick();
    var d = st.duration || engine.duration();
    var t = Math.max(0, Math.min(d ? d - 2000 : Infinity, estTime() + delta));
    st.lastTime = t; st.lastTs = performance.now();
    engine.seek(t);
    showOsd();
  }
  function seekTo(t) {
    stopTrick();
    st.lastTime = t; st.lastTs = performance.now();
    engine.seek(t);
  }
  function scrubStep(dir) {
    stopTrick();
    var now = performance.now();
    st.scrubCount = now - st.scrubLastTs < 550 ? st.scrubCount + 1 : 0;
    st.scrubLastTs = now;
    var base = S.get('seekStep') * 1000;
    var c = st.scrubCount;
    var mult = c < 4 ? 1 : c < 9 ? 3 : c < 15 ? 6 : c < 24 ? 18 : 36;
    var d = st.duration || engine.duration() || 0;
    var from = st.scrub !== null ? st.scrub : estTime();
    st.scrub = Math.max(0, Math.min(d ? d - 1000 : from + base, from + dir * base * mult));
    if (!osdVisible()) showOsd(ui.progress);
    clearTimeout(st.osdTimer);
    updateProgress();
    clearTimeout(st.scrubTimer);
    st.scrubTimer = setTimeout(commitScrub, 900);
  }
  function commitScrub() {
    clearTimeout(st.scrubTimer);
    if (st.scrub === null) return;
    var t = st.scrub; st.scrub = null;
    seekTo(t);
    updateProgress();
    armOsdTimer();
  }
  function cancelScrub() { clearTimeout(st.scrubTimer); st.scrub = null; updateProgress(); armOsdTimer(); }

  /* Avanço/retrocesso rápido: nativo quando possível, senão emulado por saltos */
  function trick(dir) {
    var levels = [2, 4, 8, 16, 32];
    var cur = Math.abs(st.trick), sameDir = (st.trick > 0) === (dir > 0) && st.trick !== 0;
    var next = sameDir ? levels[(levels.indexOf(cur) + 1) % levels.length] : 2;
    stopTrick(true);
    st.trick = dir * next;
    if (!st.playing) { engine.play(); st.playing = true; }
    var native = dir > 0 && next <= 16 && engine.setSpeed(next);
    if (!native) {
      st.trickTimer = setInterval(function () {
        var d = st.duration || engine.duration();
        var t = estTimeReal() + st.trick * 500;
        if (t <= 0 || (d && t >= d - 3000)) { stopTrick(); return; }
        st.lastTime = t; st.lastTs = performance.now();
        engine.seek(t);
      }, 500);
    }
    setPPIcon(); showOsd();
  }
  function stopTrick(silent) {
    if (!st.trick) return;
    clearInterval(st.trickTimer);
    if (engine && engine.speed && engine.speed !== 1) engine.setSpeed(1);
    st.trick = 0;
    if (!silent) setPPIcon();
  }

  /* ---------------- Faixas e legendas ---------------- */
  function audioLabel(a, i) {
    var parts = [P.langName(a.lang)];
    if (a.codec) parts.push(a.codec.toUpperCase());
    if (a.channels) parts.push(a.channels === 6 ? '5.1' : a.channels === 8 ? '7.1' : a.channels === 2 ? T("Estéreo") : a.channels === 1 ? 'Mono' : a.channels + 'ch');
    if (a.title) parts.push(a.title);
    return (i + 1) + '. ' + parts.join(' · ');
  }

  function autoSelect() {
    if (st.autoSelected) return;
    st.autoSelected = true;
    var item0 = st.item;
    var wait = item0.subsReady ? Promise.race([item0.subsReady, new Promise(function (r) { setTimeout(r, 8000); })]) : Promise.resolve();
    wait.then(function () { if (st.item === item0) doAutoSelect(); });
  }
  function doAutoSelect() {
    var item = st.item, tr = engine.tracks();
    var audioLang = '';
    // ÁUDIO
    if (item.customAudio) {
      var ca = item.customAudio.filter(function (a) { return a.selected; })[0];
      audioLang = ca ? P.langKey(ca.lang) : '';
    } else if (tr.audio.length) {
      var pref = S.get('audioLang'), fb = S.get('audioFallback');
      var supported = tr.audio.filter(function (a) { return !UNSUPPORTED_AUDIO.test(a.codec); });
      var cur = tr.audio.filter(function (a) { return a.selected; })[0] || tr.audio[0];
      var pick = cur;
      var byLang = function (l) { return supported.filter(function (a) { return P.langKey(a.lang) === l; })[0]; };
      if (item.preferredAudioIndex !== undefined && tr.audio[item.preferredAudioIndex]) pick = tr.audio[item.preferredAudioIndex];
      else pick = byLang(pref) || (UNSUPPORTED_AUDIO.test(cur.codec) ? null : (P.langKey(cur.lang) === pref ? cur : null)) || byLang(fb) || (UNSUPPORTED_AUDIO.test(cur.codec) ? null : cur) || supported[0] || cur;
      if (S.get('skipUnsupportedAudio') && UNSUPPORTED_AUDIO.test(pick.codec) && supported.length) pick = supported[0];
      if (pick && pick !== cur) {
        engine.selectTrack('AUDIO', pick.index);
        if (UNSUPPORTED_AUDIO.test(cur.codec)) P.toast(T("Áudio {0} não é suportado pela TV — usando {1} ({2})", cur.codec.toUpperCase(), (pick.codec || '').toUpperCase(), P.langName(pick.lang)), 5000);
      } else if (UNSUPPORTED_AUDIO.test(cur.codec) && !supported.length) {
        P.toast(T("Este vídeo só tem áudio {0}, que a TV não decodifica. Use o Jellyfin com conversão de áudio.", cur.codec.toUpperCase()), 7000);
      }
      audioLang = P.langKey(pick.lang);
    }
    // LEGENDAS
    var mode = S.get('subAuto'), prefS = S.get('subLang');
    var ext = item.externalSubs || [];
    var hasPrefExt = ext.some(function (s) { return P.langKey(s.lang) === prefS && !s.forced && !s.burn; });
    // inteligente: liga se o áudio for de outro idioma; com áudio sem idioma, liga se houver arquivo de legenda no seu idioma
    var want = mode === 'always' || (mode === 'smart' && (audioLang && audioLang !== 'und' ? audioLang !== prefS : hasPrefExt));
    var forcedOnly = mode === 'smart' && !want;
    var realExt = ext.filter(function (s) { return !s.burn && !s.mp4Embedded; });
    var mp4Ext = ext.filter(function (s) { return !s.burn && !!s.mp4Embedded; });
    var pickFrom = function (list) {
      var p = list.filter(function (s) { return P.langKey(s.lang) === prefS && !!s.forced === forcedOnly; })[0];
      if (!p && want) p = list.filter(function (s) { return P.langKey(s.lang) === prefS; })[0];
      if (!p && want && list.length === 1 && !list[0].lang) p = list[0];
      return p || null;
    };
    var extPick = pickFrom(realExt) || pickFrom(mp4Ext);
    if (!extPick && want && mp4Ext.length && !mp4Ext.some(function (s) { return s.lang; })) extPick = mp4Ext.filter(function (s) { return !s.forced; })[0] || null;
    var embPick = null;
    if (!extPick && want && !mp4Ext.length) embPick = tr.text.filter(function (t) { return P.langKey(t.lang) === prefS; })[0];
    if (item.preferredSub !== undefined && item.preferredSub !== null) {
      var ps = ext[item.preferredSub]; if (ps && !ps.burn) { extPick = ps; embPick = null; }
    }
    if (item.burnedSub) { st.sub = { mode: 'burn', index: item.burnedSub }; engine.silentSubtitle(true); return; }
    if (extPick) selectExternal(ext.indexOf(extPick), true);
    else if (embPick) selectEmbedded(embPick.index, true);
    else {
      subsOff(true);
      // sem legenda no seu idioma: baixa sozinho a feita para este arquivo (OpenSubtitles)
      var auto = S.get('autoSubDownload');
      if (want && auto !== 'off' && P.opensubs.enabled()) {
        P.opensubs.search(item).then(function (list) {
          st.osResults = { item: item, list: list };
          var pick = list.filter(function (r) { return P.opensubs.langKey(r.lang) === prefS && !r.ai && (r.hashMatch || (auto === 'best' && (r.sameRelease || r.downloads > 500))); })[0];
          if (pick && st.item === item && st.sub.mode === 'off') downloadOnline(item, pick, true);
        }).catch(function () { });
      }
    }
  }

  /* Legenda de imagem (DVDSUB/PGS): antes de pedir ao servidor para reconverter o vídeo (pesado e com
   * qualidade baixa), procura a mesma legenda em texto no OpenSubtitles; só grava no vídeo se não achar. */
  function burnOrText(d) {
    var item = st.item;
    if (!d.lang || d.forceBurn || !P.opensubs.enabled()) { d.action(); return; }
    var want = P.langKey(d.lang);
    closePanel(true);
    P.toast(T("Legenda de imagem: procurando a versão em texto (sem converter o vídeo)…"), 4000);
    P.opensubs.search(item).then(function (list) {
      if (st.item !== item) return;
      st.osResults = { item: item, list: list };
      var same = list.filter(function (r) { return P.opensubs.langKey(r.lang) === want; });
      var score = function (r) { return (r.hashMatch ? 1e9 : 0) + (r.sameRelease ? 1e8 : 0) + (r.ai ? 0 : 1e7) + (r.downloads || 0); };
      same.sort(function (a, b) { return score(b) - score(a); });
      if (same.length) {
        d.forceBurn = true; // escolher de novo grava a original no vídeo
        downloadOnline(item, same[0], true);
        setTimeout(function () { P.toast(T("Usando a versão em texto. Para gravar a original no vídeo, escolha-a de novo."), 5000); }, 5200);
        return;
      }
      P.toast(T("Não achei essa legenda em texto. O servidor vai gravá-la no vídeo."), 4000);
      d.action();
    }).catch(function () { if (st.item === item) d.action(); });
  }

  function subsOff(quiet) {
    renderer.clear();
    engine.silentSubtitle(true);
    st.sub = { mode: 'off', index: -1 };
    st.syncKey = '';
    if (!quiet) P.toast(T("Legendas desligadas"));
  }
  function selectEmbedded(index, quiet) {
    renderer.clear();
    engine.selectTrack('TEXT', index);
    engine.silentSubtitle(false);
    st.sub = { mode: 'embedded', index: index };
    st.embLog = [];
    loadSync();
    var item0 = st.item;
    setTimeout(function () {
      if (st.item === item0 && st.sub.mode === 'embedded' && st.sub.index === index) {
        engine.selectTrack('TEXT', index);
        engine.silentSubtitle(false);
      }
    }, 600);
    if (!quiet) P.toast(T("Legenda embutida ativada"));
  }
  function selectExternal(i, quiet) {
    var d = (st.item.externalSubs || [])[i];
    if (!d) return;
    if (d.burn && d.action) { burnOrText(d); return; }
    engine.silentSubtitle(true);
    st.sub = { mode: 'external', index: i };
    if (d.mp4Embedded && !d.cues && !quiet) P.toast(T("Extraindo legenda embutida do MP4…"), 2500);
    var fps = 0;
    try { var vi = engine.streamInfo().VIDEO || {}; fps = parseFloat(vi.fps || vi.framerate || vi.FrameRate || 0); if (fps > 1000) fps /= 1000; } catch (e) { }
    var loadOpts = null;
    if (d.mp4Embedded && !d.cues) {
      var firstPartial = true;
      loadOpts = {
        startMs: estTime(),
        cancelled: function () { return !st.active || st.item !== item0; },
        onPartial: function (partialCues) {
          if (st.sub.mode !== 'external' || st.sub.index !== i || st.item !== item0) return;
          renderer.load(partialCues);
          if (firstPartial) { firstPartial = false; loadSync(); }
        }
      };
    }
    var item0 = st.item;
    Promise.resolve(d.cues || (d._loading = d._loading || d.load(S.get('subEncoding'), loadOpts))).then(function (res) {
      d._loading = null;
      var cues = Array.isArray(res) ? res : P.subs.parse(res, d.hint || P.ext(d.label), fps);
      if (!d.noCache) d.cues = cues;
      if (st.sub.mode !== 'external' || st.sub.index !== i) return;
      renderer.load(cues);
      loadSync();
      autoFps(cues);
      if (!quiet) P.toast(T("Legenda: {0} ({1} falas)", d.label, cues.length));
      if (!cues.length) P.toast(T("A legenda não tem falas reconhecíveis. Tente outra codificação nas configurações."), 5000);
    }).catch(function (e) {
      d._loading = null;
      P.toast(T("Não foi possível carregar a legenda: {0}", e && e.message || e), 5000);
    });
  }
  function setSubOffset(ms) {
    st.sync.offset = Math.round(ms / 50) * 50;
    st.sync.points = [];
    applySync(); saveSyncSoon();
  }

  /* ---------- Sincronia por legenda (salva por vídeo + arquivo de legenda) ---------- */
  function subKey() {
    if (st.sub.mode === 'external') { var d = (st.item.externalSubs || [])[st.sub.index]; return d ? 'x:' + d.label : ''; }
    if (st.sub.mode === 'embedded') return 'e:' + st.sub.index;
    return '';
  }
  function loadSync() {
    st.syncKey = subKey();
    var v = st.syncMap[st.syncKey];
    st.sync = v ? { offset: v.offset || 0, scale: v.scale || 1, points: (v.points || []).slice(), auto: v.auto || '' } : { offset: 0, scale: 1, points: [], auto: '' };
    applySync();
  }
  function applySync() {
    renderer.offset = st.sync.offset;
    renderer.scale = st.sub.mode === 'external' ? (st.sync.scale || 1) : 1;
    if (st.sub.mode === 'embedded') engine.subtitleOffset(Math.round(st.sync.offset));
  }
  function saveSync() {
    if (!st.item || !st.syncKey) return;
    st.syncMap[st.syncKey] = { offset: Math.round(st.sync.offset), scale: st.sync.scale, points: st.sync.points.slice(-6), auto: st.sync.auto };
    P.history.patch(st.item, { sync: st.syncMap });
  }
  var saveSyncSoon = P.debounce(saveSync, 800);

  var FPS_PRESETS = [
    { v: 1, label: T("Normal") },
    { v: 23.976 / 25, label: T("23,976 → 25 qps") },
    { v: 25 / 23.976, label: T("25 → 23,976 qps") },
    { v: 24 / 25, label: T("24 → 25 qps") },
    { v: 25 / 24, label: T("25 → 24 qps") },
    { v: 23.976 / 24, label: T("24 → 23,976 qps") },
    { v: 24 / 23.976, label: T("23,976 → 24 qps") }
  ];
  function scaleLabel(k) {
    var p = FPS_PRESETS.filter(function (x) { return Math.abs(x.v - k) < 0.0004; })[0];
    return p ? p.label : T("Ajustada ({0}%)", (k * 100).toFixed(2).replace('.', P.dec));
  }

  /* Causa nº 1 de dessincronia: legenda feita para outra versão (25 x 23,976 qps).
   * Se a legenda passa do fim do vídeo, a velocidade está errada: corrige sozinho. */
  function autoFps(cues) {
    if (!S.get('autoFps') || st.sync.points.length || st.sync.scale !== 1 || st.sync.auto === 'off') return;
    var d = st.duration || engine.duration();
    if (!d || !cues.length) return;
    var last = 0; cues.forEach(function (c) { if (c.end > last) last = c.end; });
    // só com evidência clara: a legenda passa do fim do vídeo por mais de 15 s (ou 2% da duração).
    // Um simples atraso de alguns segundos nunca dispara isso.
    if (last - d <= Math.max(15000, d * 0.02)) return;
    var pick = [23.976 / 25, 24 / 25, 25 / 30, 23.976 / 30].filter(function (k) { return last * k <= d + 1500 && last * k >= d * 0.75; })[0];
    if (!pick) return;
    st.sync.scale = pick; st.sync.auto = 'fps';
    applySync(); saveSync();
    P.toast(T("Legenda de outra versão detectada: velocidade corrigida ({0})", scaleLabel(pick)), 6000);
  }

  /* Pontos de sincronia: 1 ponto = corrige o atraso; 2+ pontos distantes = corrige também a velocidade */
  function addSyncPoint(sTime, vTime) {
    var pts = st.sync.points.filter(function (p) { return Math.abs(p.s - sTime) > 120000; });
    pts.push({ s: sTime, v: vTime });
    pts.sort(function (a, b) { return a.s - b.s; });
    st.sync.points = pts.slice(-6);
    pts = st.sync.points;
    if (st.sub.mode === 'external' && pts.length >= 2 && pts[pts.length - 1].s - pts[0].s >= 180000) {
      var n = pts.length, ms = 0, mv = 0;
      pts.forEach(function (p) { ms += p.s; mv += p.v; }); ms /= n; mv /= n;
      var num = 0, den = 0;
      pts.forEach(function (p) { num += (p.s - ms) * (p.v - mv); den += (p.s - ms) * (p.s - ms); });
      var a = den ? num / den : 1;
      if (a > 0.9 && a < 1.1) { st.sync.scale = a; st.sync.offset = mv - a * ms; st.sync.auto = 'points'; return 'scale'; }
    }
    st.sync.offset = vTime - sTime * (st.sub.mode === 'external' ? (st.sync.scale || 1) : 1);
    return 'offset';
  }

  function fmtSec(ms) { return (Math.abs(ms) / 1000).toFixed(1).replace('.', P.dec) + ' s'; }

  /* ---------- Sincronia rápida: aperte OK quando ouvir a fala ---------- */
  function plain(html) { return String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }
  function startQuickSync() {
    if (st.sub.mode !== 'external' && st.sub.mode !== 'embedded') { P.toast(T("Ative uma legenda primeiro")); return; }
    var list, idx = -1, t = estTimeReal();
    if (st.sub.mode === 'external') {
      if (!renderer.cues.length) { P.toast(T("A legenda ainda está carregando")); return; }
      list = renderer.cues.map(function (c) { return { s: c.start, text: plain(c.html) }; });
      var sNow = (t - st.sync.offset) / (st.sync.scale || 1);
      for (var i = 0; i < list.length; i++) {
        if (list[i].s > sNow + 1500) break;
        if (list[i].text.length >= 10) idx = i;
      }
      if (idx < 0) for (var j = 0; j < list.length; j++) if (list[j].s > sNow && list[j].text.length >= 6) { idx = j; break; }
      if (idx < 0) idx = 0;
    } else {
      if (!st.embLog.length) { P.toast(T("Espere aparecer uma fala da legenda e aperte o amarelo de novo"), 4000); return; }
      list = st.embLog.slice();
      idx = list.length - 1;
      for (var k = list.length - 1; k >= 0; k--) if (list[k].text.length >= 10) { idx = k; break; }
    }
    closePanel(true); hideOsd(); hideSkip();
    st.qs = { list: list, idx: idx, mode: st.sub.mode };
    $('subs-layer').style.visibility = 'hidden';
    if (!st.playing) togglePause();
    qsGoto(idx);
  }
  function qsShowTime(entry) {
    // momento em que a fala aparece hoje no vídeo
    return st.qs.mode === 'external' ? entry.s * (st.sync.scale || 1) + st.sync.offset : entry.v;
  }
  function qsGoto(i) {
    var q = st.qs;
    q.idx = Math.max(0, Math.min(q.list.length - 1, i));
    var e = q.list[q.idx];
    seekTo(Math.max(0, qsShowTime(e) - 12000));
    var w = ui.qs;
    w.innerHTML = '';
    w.appendChild(P.el('div.nu-label', { text: T("Sincronia rápida{0}", st.sync.points.length ? T(" · 2º ponto") : '') }));
    w.appendChild(P.el('div.qs-ask', { text: T("Aperte OK no momento em que ouvir:") }));
    w.appendChild(P.el('div.qs-line', { text: '“' + e.text + '”' }));
    w.appendChild(P.el('div.qs-help', { text: T("◀ fala anterior · próxima fala ▶ · Voltar cancela") }));
    if (st.sync.points.length && q.mode === 'external') w.appendChild(P.el('div.qs-help', { text: T("Com dois pontos distantes o app corrige também a velocidade da legenda.") }));
    w.classList.remove('hidden');
  }
  function qsMark() {
    var q = st.qs; if (!q) return;
    var e = q.list[q.idx], heard = estTimeReal(), before = st.sync.offset, result;
    if (q.mode === 'external') result = addSyncPoint(e.s, heard);
    else { st.sync.offset = st.sync.offset + (heard - e.v); result = 'offset'; }
    qsClose();
    applySync(); saveSync();
    var delta = st.sync.offset - before;
    var msg = result === 'scale' ? T("Sincronia e velocidade corrigidas ({0})", scaleLabel(st.sync.scale)) :
      (Math.abs(delta) < 150 ? T("A legenda já estava sincronizada") : T("Legenda {0} {1}", delta > 0 ? 'atrasada' : 'adiantada', fmtSec(delta)));
    P.toast(msg + (result !== 'scale' && q.mode === 'external' ? '. Se sair de sincronia mais tarde, repita: o app corrige a velocidade.' : ''), 5500);
  }
  function qsClose() {
    st.qs = null;
    ui.qs.classList.add('hidden');
    $('subs-layer').style.visibility = '';
  }
  function resetSync() {
    st.sync = { offset: 0, scale: 1, points: [], auto: 'off' };
    applySync(); saveSync();
    P.toast(T("Sincronia da legenda redefinida"));
  }

  /* ---------------- Painéis ---------------- */
  function openPanel(title, build) {
    closePanel(true);
    clearTimeout(st.osdTimer);
    var p = ui.panel;
    p.innerHTML = '';
    p.appendChild(P.el('div.panel-title', { text: title }));
    var body = P.el('div.panel-body');
    p.appendChild(body);
    build(body);
    p.classList.remove('hidden');
    st.panel = { title: title, build: build };
    P.nav.pushScope(p, p.querySelector('.focusable.selected') || null);
  }
  function rebuildPanel() {
    if (!st.panel) return;
    var cur = P.nav.current(), key = cur && cur.dataset.key;
    var body = ui.panel.querySelector('.panel-body'), scroll = body.scrollTop;
    body.innerHTML = '';
    st.panel.build(body);
    body.scrollTop = scroll;
    var again = key && body.querySelector('[data-key="' + key + '"]');
    P.nav.focus(again || body.querySelector('.focusable'), { scroll: false });
  }
  function closePanel(silent) {
    if (!st.panel) return;
    ui.panel.classList.add('hidden');
    P.nav.popScope(ui.panel);
    st.panel = null;
    if (!silent) armOsdTimer();
  }

  function choice(body, key, label, sub, selected, fn, cls) {
    var el = P.el('div.panel-item.focusable' + (selected ? '.selected' : '') + (cls ? '.' + cls : ''), { data: { key: key } }, [
      P.el('span.check', { html: selected ? P.icon('check') : '' }),
      P.el('div.pi-text', null, [P.el('div.pi-label', { text: label }), sub ? P.el('div.pi-sub', { text: sub }) : null])
    ]);
    el._activate = fn;
    body.appendChild(el);
    return el;
  }
  function section(body, t) { body.appendChild(P.el('div.panel-section', { text: t })); }

  function openSubsPanel() {
    openPanel(T("Legendas"), function (body) {
      var tr = engine.tracks(), ext = st.item.externalSubs || [];
      choice(body, 'off', T("Desligadas"), null, st.sub.mode === 'off', function () { subsOff(); rebuildPanel(); });
      if (ext.length) section(body, T("Arquivos de legenda"));
      ext.forEach(function (d, i) {
        var sel = (st.sub.mode === 'external' && st.sub.index === i) || (st.sub.mode === 'burn' && st.item.burnedSub === d.key);
        choice(body, 'ext' + i, d.label, [d.lang ? P.langName(d.lang) : '', d.forced ? T("Forçada") : '', d.burn ? (d.action && d.key !== undefined && !d.forceBurn && P.opensubs.enabled() ? T("Imagem · usa a versão em texto, sem converter o vídeo") : T("Imagem (o servidor converte o vídeo)")) : (d.hint || P.ext(d.label)).toUpperCase()].filter(Boolean).join(' · '),
          sel, function () { selectExternal(i); rebuildPanel(); });
      });
      choice(body, 'online', T("Buscar legenda online…"), P.opensubs.enabled() ? T("OpenSubtitles · identifica a versão exata do arquivo") : T("Configure a chave do OpenSubtitles nas configurações"), false, function () { openOnlineSubs(); }, 'accent');
      // MP4: as faixas embutidas já aparecem acima, lidas pelo próprio app (o AVPlay falha nelas em 4K HDR)
      var embText = ext.some(function (d) { return d.mp4Embedded; }) ? [] : tr.text;
      if (embText.length) section(body, T("Embutidas no vídeo"));
      embText.forEach(function (t, i) {
        choice(body, 'emb' + t.index, (i + 1) + '. ' + P.langName(t.lang), t.codec ? T("Formato: {0}", t.codec) : null,
          st.sub.mode === 'embedded' && st.sub.index === t.index, function () { selectEmbedded(t.index); rebuildPanel(); });
      });
      section(body, T("Sincronia"));
      var active = st.sub.mode === 'external' || st.sub.mode === 'embedded';
      if (active) {
        var stat = [];
        if (Math.abs(st.sync.offset) >= 50) stat.push((st.sync.offset > 0 ? T("atrasada ") : T("adiantada ")) + fmtSec(st.sync.offset));
        if (st.sub.mode === 'external' && Math.abs(st.sync.scale - 1) > 0.0002) stat.push('velocidade: ' + scaleLabel(st.sync.scale) + (st.sync.auto === 'fps' ? T(" (automático)") : ''));
        body.appendChild(P.el('div.panel-note', { text: stat.length ? T("Ajuste salvo para esta legenda: {0}.", stat.join(' · ')) : T("Sem ajustes nesta legenda.") }));
      }
      choice(body, 'qsync', T("Sincronia rápida"), active ? T("Aperte OK quando ouvir a fala · botão amarelo") : T("Ative uma legenda primeiro"), false, function () { startQuickSync(); }, 'accent');
      if (st.sub.mode === 'external') {
        body.appendChild(P.ui.optionRow({ key: 'speed', label: T("Velocidade da legenda"), desc: T("Legenda → vídeo. Para legenda de outra versão, que vai saindo de sincronia aos poucos"), options: FPS_PRESETS,
          get: function () { var k = st.sync.scale; var p = FPS_PRESETS.filter(function (x) { return Math.abs(x.v - k) < 0.0004; })[0]; return p ? p.v : 1; },
          set: function (v) { st.sync.scale = v; st.sync.points = []; st.sync.auto = v === 1 ? 'off' : 'manual'; applySync(); saveSyncSoon(); } }));
      }
      if (active && (Math.abs(st.sync.offset) >= 50 || Math.abs(st.sync.scale - 1) > 0.0002)) choice(body, 'rsync', T("Redefinir sincronia"), null, false, function () { resetSync(); rebuildPanel(); });
      body.appendChild(P.ui.rangeRow({ key: 'offset', label: T("Atraso (ajuste fino)"), min: -60000, max: 60000, step: 100,
        get: function () { return Math.round(st.sync.offset); }, set: setSubOffset,
        fmt: function (v) { return (v > 0 ? '+' : '') + (v / 1000).toFixed(1).replace('.', P.dec) + ' s'; },
        hint: T("◀ adiantar · atrasar ▶") }));
      section(body, T("Aparência"));
      P.ui.subtitleQuickRows(body);
    });
  }

  function openAudioPanel() {
    openPanel(T("Áudio"), function (body) {
      if (st.item.customAudio) {
        st.item.customAudio.forEach(function (a, i) {
          choice(body, 'ca' + i, audioLabel(a, i), a.note || null, a.selected, function () { a.select(); closePanel(); });
        });
        return;
      }
      var tr = engine.tracks();
      if (!tr.audio.length) body.appendChild(P.el('div.panel-empty', { text: T("Nenhuma faixa de áudio informada pelo player.") }));
      tr.audio.forEach(function (a, i) {
        var bad = UNSUPPORTED_AUDIO.test(a.codec);
        choice(body, 'a' + a.index, audioLabel(a, i), bad ? T("A TV não decodifica este formato") : null, a.selected, function () {
          if (bad) P.toast(T("Atenção: a TV não decodifica {0}. O som pode ficar mudo.", a.codec.toUpperCase()), 5000);
          engine.selectTrack('AUDIO', a.index);
          setTimeout(rebuildPanel, 400);
        }, bad ? 'warn' : '');
      });
    });
  }

  var DISPLAY_MODES = [
    ['PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO', T("Automático"), T("Mantém a proporção original")],
    ['PLAYER_DISPLAY_MODE_LETTER_BOX', T("Letterbox"), T("Encaixa com barras pretas")],
    ['PLAYER_DISPLAY_MODE_FULL_SCREEN', T("Tela cheia"), T("Estica para preencher 16:9")],
    ['PLAYER_DISPLAY_MODE_ORIGIN_SIZE', T("Tamanho original"), T("Pixel a pixel, sem escala")]
  ];
  function openScreenPanel() {
    openPanel(T("Tela e imagem"), function (body) {
      section(body, T("Proporção"));
      var cur = st.displayMode || S.get('displayMode');
      DISPLAY_MODES.forEach(function (m) {
        choice(body, m[0], m[1], m[2], cur === m[0], function () {
          if (engine.setDisplayMode(m[0])) { st.displayMode = m[0]; S.set('displayMode', m[0]); rebuildPanel(); }
          else P.toast(T("Modo não suportado neste vídeo"));
        });
      });
      var vers = st.item.versions;
      if (vers && vers.length > 1) {
        section(body, T("Versão do arquivo"));
        vers.forEach(function (v) {
          choice(body, 'ver' + v.id, v.label, (v.width ? T("{0} px de largura", v.width) : '') + (v.bitrate ? T(" · {0} Mbps", (v.bitrate / 1e6).toFixed(1).replace('.', P.dec)) : ''), v.selected, function () { if (!v.selected) v.select(); });
        });
      }
      section(body, T("Imagem"));
      var vw = videoWidth();
      body.appendChild(P.el('div.panel-note', { text: vw ? (vw >= P.tv.caps.maxWidth - 100 ? T("Vídeo na resolução da tela: exibido pixel a pixel, sem ampliação.") :
        T("Vídeo em {1}: o processador da TV amplia para a tela ({0}). Os ajustes de imagem da TV (Modo de imagem, Nitidez, Clareza) fazem diferença aqui.", P.tv.panel, vw >= 1900 ? '1080p' : vw >= 1200 ? '720p' : T("{0} px", vw))) : T("Informação de resolução indisponível.") }));
      choice(body, 'guide', T("Guia de ajustes de imagem da TV"), T("Configurações recomendadas para 1080p e para HDR"), false, function () { P.ui.imageGuide(vw); });
      section(body, T("Avanço rápido"));
      [2, 4, 8, 16].forEach(function (s) {
        choice(body, 'sp' + s, s + 'x', T("Use também ⏩ / ⏪ no controle"), st.trick === s, function () {
          stopTrick(true); st.trick = 0;
          while (Math.abs(st.trick) !== s) trick(1);
          closePanel();
        });
      });
    });
  }
  function cycleDisplayMode() {
    var cur = st.displayMode || S.get('displayMode');
    var i = DISPLAY_MODES.map(function (m) { return m[0]; }).indexOf(cur);
    var n = DISPLAY_MODES[(i + 1) % DISPLAY_MODES.length];
    if (engine.setDisplayMode(n[0])) { st.displayMode = n[0]; S.set('displayMode', n[0]); P.toast(T("Tela: {0}", n[1])); }
  }

  function openInfoPanel() {
    openPanel(T("Informações"), function (body) {
      var info = engine.streamInfo(), tr = engine.tracks();
      var v = info.VIDEO || {}, a = info.AUDIO || {}, t = info.TEXT || {};
      var rows = [];
      var w = v.Width || v.width, h = v.Height || v.height;
      rows.push([T("Título"), st.item.title]);
      if (st.item.officialRating && P.ratingBadge) rows.push([T("Classificação"), { html: P.ratingBadge(st.item.officialRating) }]);
      if (st.item.subtitle) rows.push([T("Detalhe"), st.item.subtitle]);
      rows.push([T("Motor"), engine.name + (engine.name === 'AVPlay' ? T(" (decodificação por hardware)") : '')]);
      if (w) rows.push([T("Resolução"), w + ' × ' + h + (+w >= 3800 ? T("  (4K UHD)") : +w >= 1900 ? T("  (Full HD)") : '')]);
      var vc = v.fourCC || v.codec || v.mimetype; if (vc) rows.push([T("Codec de vídeo"), String(vc).toUpperCase()]);
      var fps = v.fps || v.framerate || v.FrameRate; if (fps) { var f = parseFloat(fps); if (f > 1000) f /= 1000; rows.push(['Quadros/s', f.toFixed(3).replace(/\.?0+$/, '')]); }
      var vbr = v.Bit_rate || v.bitrate || v.bit_rate; if (+vbr) rows.push([T("Taxa de vídeo"), T("{0} Mbps", (+vbr / 1e6).toFixed(1).replace('.', P.dec))]);
      Object.keys(v).forEach(function (k) {
        if (/hdr|color|colour|transfer|primar|bit_?depth|matrix/i.test(k)) rows.push([k, String(v[k])]);
      });
      var ac = a.fourCC || a.codec; if (ac) rows.push([T("Codec de áudio"), String(ac).toUpperCase() + (a.channels ? T(" · {0} canais", a.channels) : '') + (a.sample_rate ? T(" · {0} Hz", a.sample_rate) : '')]);
      if (a.language) rows.push([T("Idioma do áudio"), P.langName(a.language)]);
      rows.push([T("Faixas"), T("{0} de áudio · {1} de legenda embutida · {2} externa(s)", tr.audio.length, tr.text.length, (st.item.externalSubs || []).length)]);
      rows.push([T("Legenda ativa"), st.sub.mode === 'off' ? T("Nenhuma") : st.sub.mode === 'external' ? (st.item.externalSubs[st.sub.index] || {}).label : st.sub.mode === 'burn' ? T("Gravada no vídeo (servidor)") : T("Embutida #{0}", st.sub.index)]);
      rows.push([T("Duração"), P.fmtTime(st.duration)]);
      rows.push([T("Origem"), st.item.displayUrl || st.item.url]);
      if (st.item.techNote) rows.push([T("Modo"), st.item.techNote]);
      if (st.item.compat && st.item.compat.issues.length) rows.push([T("Compatibilidade"), st.item.compat.issues.join(' ')]);
      if (+w && +w < P.tv.caps.maxWidth - 100) rows.push([T("Ampliação"), T("{0} → {1} pelo processador da TV", +w >= 1900 ? '1080p' : +w >= 1200 ? '720p' : T("{0} px", w), P.tv.panel)]);
      if (st.chapters && st.chapters.length) rows.push([T("Capítulos"), st.chapters.length + (st.segments && st.segments.length ? T(" · {0} marcados", st.segments.map(function (x) { return { intro: 'abertura', outro: T("créditos"), recap: T("recapitulação"), preview: T("prévia"), commercial: 'comercial' }[x.type] || x.type; }).join(', ')) : '')]);
      else if (st.segments && st.segments.length) rows.push([T("Marcadores"), T("{0} trecho(s) pulável(is)", st.segments.length)]);
      if (st.item.trickplay) rows.push([T("Miniaturas"), T("Sim (trickplay do servidor)")]);
      rows.push(['HDR', P.tv.hdr ? T("TV compatível com HDR10 / HDR10+ / HLG — o modo HDR é ativado automaticamente pelo hardware quando o vídeo tem metadados HDR") : T("Não detectado")]);
      var tbl = P.el('div.info-table');
      rows.forEach(function (r) { var iv = r[1] && typeof r[1] === 'object' && r[1].html !== undefined ? P.el('div.iv', { html: r[1].html }) : P.el('div.iv', { text: r[1] === undefined ? '' : String(r[1]) }); tbl.appendChild(P.el('div.info-row', null, [P.el('div.ik', { text: r[0] }), iv])); });
      var holder = P.el('div.focusable.info-holder', null, tbl);
      holder._onKey = function (n) {
        var b = ui.panel.querySelector('.panel-body');
        if (n === 'Down') { b.scrollTop += 120; return true; }
        if (n === 'Up') { b.scrollTop -= 120; return true; }
        return false;
      };
      body.appendChild(holder);
    });
  }

  /* ---------------- Próximo episódio ---------------- */
  function showNextUp() {
    var nxt = st.queue[st.index + 1];
    st.nextLeft = S.get('autoNextDelay');
    ui.next.innerHTML = '';
    ui.next.appendChild(P.el('div.nu-label', { text: T("A seguir") }));
    ui.next.appendChild(P.el('div.nu-title', { text: nxt.title }));
    var cd = P.el('div.nu-count');
    ui.next.appendChild(cd);
    var go = P.el('div.btn.primary.focusable', { text: T("Assistir agora") }); go._activate = function () { hideNextUp(); playIndex(st.index + 1); };
    var cancel = P.el('div.btn.focusable', { text: T("Cancelar") }); cancel._activate = function () { hideNextUp(); stop(); };
    ui.next.appendChild(P.el('div.nu-actions', null, [go, cancel]));
    ui.next.classList.remove('hidden');
    hideOsd(); closePanel(true);
    P.nav.pushScope(ui.next, go);
    var tick = function () {
      cd.textContent = T("Começa em {0} s", st.nextLeft);
      if (st.nextLeft-- <= 0) { hideNextUp(); playIndex(st.index + 1); }
    };
    tick();
    st.nextTimer = setInterval(tick, 1000);
  }
  function hideNextUp() {
    clearInterval(st.nextTimer);
    if (ui.next.classList.contains('hidden')) return;
    ui.next.classList.add('hidden');
    P.nav.popScope(ui.next);
  }

  /* ---------------- Integração com a fonte (Jellyfin etc.) ---------------- */
  function reportProgress(paused) {
    if (!st.item) return;
    var t = estTimeReal(), d = st.duration;
    P.history.save(st.item, t, d, { sync: st.syncMap });
    if (st.item.onProgress) { try { st.item.onProgress(t, paused || !st.playing); } catch (e) { } }
  }

  /* ---------------- Ciclo de vida ---------------- */
  function onEngineEvent(type, a, b) {
    switch (type) {
      case 'time':
        if (engine.seeking) break; // ignora o tempo antigo enquanto a TV ainda está indo para a nova posição
        if (a !== st.lastTime && (st.buffering || !ui.buffer.classList.contains('hidden'))) bufferingDone();
        st.lastTime = a; st.lastTs = performance.now();
        if (!st.playing && st.trick === 0 && engine.state() === 'PLAYING') { st.playing = true; setPPIcon(); }
        break;
      case 'buffering':
        if (a === 'start') { st.buffering = true; ui.bufferPct.textContent = ''; spinner(true); }
        else if (a === 'end' || +a >= 100) bufferingDone();
        else ui.bufferPct.textContent = a + '%';
        break;
      case 'ready':
        st.readyOnce = true;
        (function (it) { setTimeout(function () { if (st.item === it) loadExtras(it); }, 1200); })(st.item);
        bufferingDone();
        st.playing = true; st.ended = false;
        st.duration = engine.duration();
        st.lastTs = performance.now();
        setScreenSaver(false);
        setPPIcon();
        updateBadges();
        setTimeout(autoSelect, 300);
        drawTicks();
        if (st.item.onStart) { try { st.item.onStart(); } catch (e) { } }
        showOsd();
        break;
      case 'seeked':
        st.lastTime = a; st.lastTs = performance.now();
        if (!st.buffering) spinner(false);
        break;
      case 'seekfail':
        // a TV não conseguiu ir para a posição: reabre o vídeo já começando nela
        seekByReopen(a);
        break;
      case 'subtitle':
        if (st.sub.mode === 'embedded') {
          renderer.showEmbedded(a, b);
          var tx = plain(a);
          if (tx) { st.embLog.push({ v: estTimeReal(), text: tx }); if (st.embLog.length > 40) st.embLog.shift(); }
        }
        break;
      case 'ended':
        st.ended = true; st.playing = false;
        P.history.save(st.item, st.duration, st.duration);
        if (st.item.onStop) { try { st.item.onStop(st.duration, true); } catch (e) { } }
        if (sleep.mode === 'end') { sleepFire(); break; }
        if (S.get('autoNext') && st.index + 1 < st.queue.length) showNextUp();
        else stop(true);
        break;
      case 'error':
        bufferingDone();
        P.ui.alert(T("Não foi possível reproduzir"), a + (st.item.errorHint ? '\n\n' + st.item.errorHint : ''), function () { stop(true); });
        break;
      case 'event':
        if (a === 'PLAYER_MSG_RESOLUTION_CHANGED' || a === 'PLAYER_MSG_BITRATE_CHANGE') updateBadges();
        break;
    }
  }

  function renderOsdSub(item) {
    if (!ui.sub || !item) return;
    var badge = item.officialRating && P.ratingBadge ? P.ratingBadge(item.officialRating).replace('class="', 'class="osd-cind ') : '';
    var txt = item.subtitle ? '<span>' + P.escapeHtml(item.subtitle) + '</span>' : '';
    ui.sub.innerHTML = badge + txt;
  }

  function updateBadges() {
    var v = (engine.streamInfo().VIDEO) || {};
    var w = +(v.Width || v.width || 0), parts = [];
    if (w >= 3800) parts.push('4K'); else if (w >= 1900) parts.push('FHD'); else if (w >= 1200) parts.push('HD');
    var c = String(v.fourCC || '').toUpperCase();
    if (/HEVC|H265|HVC|HEV/.test(c)) parts.push('HEVC'); else if (/AV1|AV01/.test(c)) parts.push('AV1'); else if (/VP9|VP09/.test(c)) parts.push('VP9'); else if (/H264|AVC/.test(c)) parts.push('H.264');
    var hdrKey = Object.keys(v).filter(function (k) { return /hdr/i.test(k); })[0];
    if (hdrKey && v[hdrKey] && v[hdrKey] !== '0' && v[hdrKey] !== 'false') parts.push(/10\+|plus|2094/i.test(v[hdrKey]) ? 'HDR10+' : 'HDR');
    else if (/hdr10\+|hdr10plus/i.test(st.item.url + ' ' + (st.item.title || ''))) parts.push('HDR10+');
    else if (/\bhdr\b|hdr10/i.test(st.item.url)) parts.push('HDR');
    ui.badges.innerHTML = parts.map(function (p) { return '<span class="badge">' + p + '</span>'; }).join('');
  }

  function start(item, startMs) {
    st.item = item;
    st.autoSelected = false;
    st.sub = { mode: 'off', index: -1 };
    var h = P.history.get(item.id);
    st.syncMap = (h && h.sync) || {};
    if (h && h.subOffset && !h.sync) st.syncMap = {}; // formato antigo (1.0/1.1): descartado
    st.sync = { offset: 0, scale: 1, points: [], auto: '' }; st.syncKey = ''; st.embLog = [];
    if (st.qs) qsClose();
    st.duration = 0; st.lastTime = startMs || 0; st.lastTs = performance.now(); st.playing = false;
    renderer.clear();
    ui.title.textContent = item.title || '';
    renderOsdSub(item);
    ui.badges.innerHTML = '';
    ui.btn_prev.classList.toggle('disabled', st.index <= 0);
    ui.btn_next.classList.toggle('disabled', st.index >= st.queue.length - 1);
    st.readyOnce = false;
    st.buffering = true; ui.bufferPct.textContent = ''; spinner(true, true);
    st.displayMode = S.get('displayMode');
    hideSkip(); st.osResults = null;
    // legendas baixadas antes (itens que não são do USB)
    P.opensubs.cacheGet(item.id).forEach(function (e) {
      item.externalSubs = item.externalSubs || [];
      if (!item.externalSubs.some(function (x) { return x.label === T("{0} (baixada)", e.name); }))
        item.externalSubs.push({ label: T("{0} (baixada)", e.name), lang: e.lang, hint: 'srt', load: function () { return e.text; } });
    });
    try {
      engine.open(item.url, { startMs: startMs || 0, displayMode: st.displayMode, mode4k: S.get('mode4k'), bufferSecs: S.get('bufferSecs'), maxQuality: S.get('maxQuality') }, onEngineEvent);
      st.chapters = []; st.segments = []; drawTicks();
      // capas/títulos/classificação do TMDB em segundo plano (antes atrasava o início em até 2,5 s)
      if (item.decorateMeta && !item.meta && P.tmdb.enabled()) {
        P.tmdb.decorate(item).then(function (it) {
          if (st.item !== item || !it.meta) return;
          ui.title.textContent = it.title || '';
          renderOsdSub(it);
        });
      } else if (item.meta && !item.officialRating && P.tmdb.cert) {
        P.tmdb.cert(item.meta.type, item.meta.id).then(function (c) {
          if (c && st.item === item) { item.officialRating = c; renderOsdSub(item); }
        });
      }
    } catch (e) {
      onEngineEvent('error', (e && e.message) || String(e));
    }
    clearInterval(st.saveTimer);
    st.saveTimer = setInterval(function () { if (st.playing) reportProgress(false); }, 10000);
  }

  /* Retomada inteligente: quanto mais tempo longe, mais volta para relembrar a cena */
  function smartRewind(awayMs) {
    if (!S.get('smartResume')) return 0;
    if (awayMs === null || awayMs === undefined) return 10000;
    return awayMs < 10 * 60000 ? 3000 : awayMs < 3600000 ? 6000 : awayMs < 86400000 ? 10000 : awayMs < 7 * 86400000 ? 20000 : 30000;
  }
  function agoText(ms) {
    if (ms === null || ms === undefined) return '';
    var m = Math.round(ms / 60000);
    return m < 2 ? T("agora há pouco") : m < 60 ? T("há {0} min", m) : m < 1440 ? T("há {0} h", Math.round(m / 60)) : (m < 2880 ? T("há 1 dia") : T("há {0} dias", Math.round(m / 1440)));
  }
  function resolveStart(item, cb) {
    var h = P.history.get(item.id);
    var pos = item.resumeMs !== undefined && item.resumeMs !== null ? item.resumeMs : (h && !h.done ? h.pos : 0);
    if (item.forceStart !== undefined) return cb(item.forceStart);
    var mode = S.get('resume');
    if (!pos || pos < 30000 || mode === 'never') return cb(0);
    var away = h && h.ts ? Date.now() - h.ts : null;
    var rw = Math.min(smartRewind(away), pos);
    var from = pos - rw;
    var note = rw ? T(" Voltando {0} s para relembrar a cena.", Math.round(rw / 1000)) : '';
    if (mode === 'always') { if (rw) P.toast(T("Continuando de {0} (voltou {1} s)", P.fmtTime(from), Math.round(rw / 1000))); return cb(from); }
    P.ui.confirm(item.title, T("Você parou em {0}{1}.{2}", P.fmtTime(pos), away !== null ? ' (' + agoText(away) + ')' : '', note), [
      { label: T("Continuar de {0}", P.fmtTime(from)), primary: true, fn: function () { cb(from); } },
      { label: T("Começar do início"), fn: function () { cb(0); } }
    ], function () { if (!st.engineOpen) close(); });
  }

  function playIndex(i) {
    if (i < 0 || i >= st.queue.length) return;
    var prev = st.item;
    if (prev && st.engineOpen) {
      reportProgress(true);
      if (prev.onStop) { try { prev.onStop(estTimeReal(), false); } catch (e) { } }
    }
    hideNextUp(); closePanel(true); stopTrick(true);
    st.index = i;
    var it = st.queue[i];
    Promise.resolve(it.prepare ? it.prepare() : it).then(function (item) {
      // confere os codecs antes de abrir (lê só o cabeçalho do MKV, que costuma estar em cache)
      var chk = item.checkCompat ? Promise.race([item.checkCompat().catch(function () { return item.compat; }), new Promise(function (r) { setTimeout(function () { r(item.compat); }, 2500); })]) : Promise.resolve(item.compat);
      return chk.then(function (c) { if (c) item.compat = c; return item; });
    }).then(function (item) {
      var go = function () {
        resolveStart(item, function (ms) {
          st.engineOpen = true;
          start(item, ms);
          if (item.compat && item.compat.level === 'warn') setTimeout(function () { P.toast('⚠ ' + item.compat.issues[0], 6000); }, 1500);
        });
      };
      var c = item.compat;
      if (c && c.level === 'block' && !item.compatAck) {
        P.ui.confirm(T("⚠ A TV pode não reproduzir este vídeo"), c.issues.join('\n\n'), [
          { label: T("Voltar"), primary: true, fn: function () { if (!st.engineOpen) close(); else stop(); } },
          { label: T("Tentar mesmo assim"), fn: function () { item.compatAck = true; go(); } }
        ], function () { if (!st.engineOpen) close(); else stop(); });
        return;
      }
      go();
    }).catch(function (e) {
      P.ui.alert(T("Erro ao preparar o vídeo"), (e && e.message) || String(e), function () { if (!st.engineOpen) close(); });
    });
  }

  function open(queue, index) {
    if (!engine) engine = P.createEngine();
    if (!ui.osd) buildOsd();
    st.queue = queue; st.active = true; st.engineOpen = false;
    document.body.classList.add('playing');
    ui.layer.classList.remove('hidden');
    clearInterval(st.subTimer);
    st.subTimer = setInterval(subTick, 100);
    clearInterval(st.segTimer);
    st.segTimer = setInterval(segTick, 500);
    clearInterval(st.spinWatch);
    st.spinWatch = setInterval(function () {
      // vigia: se a TV diz que está tocando e o tempo andou, o carregamento acabou
      if (ui.buffer.classList.contains('hidden') || !st.engineOpen || !st.readyOnce) return;
      if (!st.playing || (engine.state() === 'PLAYING' && performance.now() - st.lastTs < 1500 && st.lastTime > 0)) bufferingDone();
    }, 1000);
    playIndex(index || 0);
  }

  function stop(fromEnd) {
    if (!st.active) return;
    if (!fromEnd && st.engineOpen) {
      reportProgress(true);
      if (st.item && st.item.onStop) { try { st.item.onStop(estTimeReal(), false); } catch (e) { } }
    }
    close();
  }
  function close() {
    clearInterval(st.saveTimer); clearInterval(st.progressTimer); clearTimeout(st.osdTimer); clearTimeout(st.scrubTimer);
    clearInterval(st.subTimer); clearInterval(st.spinWatch); clearTimeout(st.spinTimer); st.buffering = false;
    clearInterval(st.segTimer); hideSkip(); st.chapters = []; st.segments = [];
    if (st.qs) qsClose();
    if (ui.buffer) spinner(false);
    stopTrick(true); hideNextUp(); closePanel(true); hideOsd();
    if (engine) engine.close();
    if (renderer) renderer.clear();
    st.active = false; st.engineOpen = false; st.item = null; st.playing = false; st.scrub = null;
    setScreenSaver(true);
    ui.layer.classList.add('hidden');
    document.body.classList.remove('playing');
    if (P.app && P.app.onPlayerClosed) P.app.onPlayerClosed();
  }

  function seekByReopen(t) {
    var item = st.item;
    if (!item || st.reopening) return;
    var now = Date.now();
    if (st.lastReopen && now - st.lastReopen < 8000) { spinner(false); P.toast(T("A TV não conseguiu ir para essa posição")); return; }
    st.lastReopen = now;
    st.reopening = true;
    stopTrick(true);
    spinner(true, true);
    var p = item.restartAt ? Promise.resolve().then(function () { return item.restartAt(t); }) : Promise.resolve(item);
    p.then(function (n) {
      st.reopening = false;
      if (st.item !== item) return;
      if (n !== item && item.onStop) { try { item.onStop(t, false); } catch (e) { } }
      st.queue[st.index] = n;
      start(n, t);
    }).catch(function () { st.reopening = false; spinner(false); P.toast(T("Não foi possível ir para essa posição")); });
  }

  /* Reabre a mesma mídia com outra URL (troca de áudio/legenda via servidor), mantendo a posição */
  function reopen(newItem) {
    var t = estTimeReal();
    if (st.item && st.item.onStop) { try { st.item.onStop(t, false); } catch (e) { } }
    closePanel(true);
    st.queue[st.index] = newItem;
    start(newItem, t);
  }


  /* ================= Capítulos, segmentos puláveis, miniaturas ================= */
  var SEG_LABEL = { intro: T("Pular abertura"), recap: T("Pular recapitulação"), outro: T("Pular créditos"), preview: T("Pular prévia"), commercial: T("Pular comercial") };
  st.chapters = []; st.segments = [];

  function videoWidth() { try { var v = engine.streamInfo().VIDEO || {}; return +(v.Width || v.width || 0) || (st.item && st.item.sourceWidth) || 0; } catch (e) { return 0; } }

  function loadExtras(item) {
    st.chapters = []; st.segments = []; st.curSeg = null; drawTicks();
    var chP = item.loadChapters ? Promise.resolve().then(item.loadChapters).catch(function () { return []; }) : Promise.resolve([]);
    var sgP = item.loadSegments ? Promise.resolve().then(item.loadSegments).catch(function () { return []; }) : Promise.resolve([]);
    chP.then(function (ch) { if (st.item !== item) return; st.chapters = ch || []; drawTicks(); });
    Promise.all([chP, sgP]).then(function (r) {
      if (st.item !== item) return;
      st.segments = (r[1] && r[1].length) ? r[1] : P.mkv.segmentsFromChapters(r[0] || []);
    });
    preloadTrick(0);
  }

  function drawTicks() {
    if (!ui.ticks) return;
    ui.ticks.innerHTML = '';
    var d = st.duration || (engine && engine.duration()) || 0;
    if (!d || !st.chapters || st.chapters.length < 2) return;
    st.chapters.forEach(function (c) {
      if (c.start <= 0 || c.start >= d) return;
      var sp = document.createElement('span'); sp.style.left = (c.start / d * 100) + '%'; ui.ticks.appendChild(sp);
    });
  }

  function chapterAt(t) { var c = null; (st.chapters || []).forEach(function (x) { if (x.start <= t + 500) c = x; }); return c; }

  function chapterJump(dir) {
    var t = estTimeReal(), list = st.chapters, target = null;
    if (dir > 0) target = list.filter(function (c) { return c.start > t + 1500; })[0];
    else {
      var cur = chapterAt(t), idx = list.indexOf(cur);
      target = cur && t - cur.start > 3000 ? cur : (list[idx - 1] || list[0]);
    }
    if (!target) return false;
    seekTo(target.start); showOsd(); P.toast(target.title, 1800);
    return true;
  }

  function openChaptersPanel() {
    openPanel(T("Capítulos"), function (body) {
      if (!st.chapters.length) { body.appendChild(P.el('div.panel-empty', { text: T("Este vídeo não tem capítulos.") })); return; }
      var cur = chapterAt(estTimeReal());
      st.chapters.forEach(function (c, i) {
        var el = choice(body, 'ch' + i, c.title, P.fmtTime(c.start), c === cur, function () { seekTo(c.start); closePanel(); });
        if (c.image) el.insertBefore(P.el('img.chap-thumb', { src: c.image }), el.children[1]);
      });
      body.appendChild(P.el('div.panel-note', { text: T("Dica: CH ▲ / CH ▼ pulam para o próximo / anterior capítulo.") }));
    });
  }

  function segTick() {
    if (!st.active || !st.engineOpen || !st.readyOnce || st.scrub !== null) return;
    var mode = S.get('skipSegments');
    if (mode === 'off' || !st.segments || !st.segments.length) { if (skipVisible()) hideSkip(); st.curSeg = null; return; }
    var t = estTimeReal();
    var seg = st.segments.filter(function (x) { return t >= x.start && t < x.end - 1500; })[0] || null;
    if (seg === st.curSeg) return;
    st.curSeg = seg;
    if (!seg) { hideSkip(); return; }
    if (mode === 'auto' && !seg.done) {
      seg.done = true;
      P.toast((SEG_LABEL[seg.type] || T("Pular trecho")).replace(T("Pular"), T("Pulando")) + '…', 2000);
      skipSegment(seg);
      return;
    }
    showSkip(seg);
  }
  function showSkip(seg) {
    if (seg.dismissed) return;
    var next = seg.type === 'outro' && st.index + 1 < st.queue.length;
    ui.skip.innerHTML = P.icon('next') + '<span>' + (next ? T("Próximo episódio") : (SEG_LABEL[seg.type] || T("Pular trecho"))) + '</span><em>OK</em>';
    ui.skip.classList.remove('hidden', 'faded');
    clearTimeout(st.skipHide);
    st.skipHide = setTimeout(function () { ui.skip.classList.add('faded'); }, 10000);
  }
  function hideSkip() { clearTimeout(st.skipHide); if (ui.skip) ui.skip.classList.add('hidden'); }
  function skipVisible() { return !!ui.skip && !ui.skip.classList.contains('hidden'); }
  function skipSegment(seg) {
    seg = seg || st.curSeg;
    hideSkip();
    if (!seg) return;
    seg.done = true;
    if (seg.type === 'outro' && st.index + 1 < st.queue.length) { playIndex(st.index + 1); return; }
    var d = st.duration || engine.duration();
    seekTo(Math.min(seg.end + 100, d ? d - 500 : seg.end));
  }

  var trickImgs = {};
  function preloadTrick(idx) {
    var tp = st.item && st.item.trickplay;
    if (!tp) return;
    [idx, idx + 1].forEach(function (i) {
      var u = tp.url(i);
      if (!trickImgs[u]) { var im = new Image(); im.src = u; trickImgs[u] = im; }
    });
  }
  function renderThumb(t) {
    var tp = st.item && st.item.trickplay, th = ui.thumb;
    if (tp) {
      var h = tp.h || Math.round(tp.w * 9 / 16);
      var n = Math.max(0, Math.min(Math.floor(t / tp.interval), (tp.count || 1e9) - 1));
      var per = tp.cols * tp.rows, tile = Math.floor(n / per), within = n % per;
      var x = within % tp.cols, y = Math.floor(within / tp.cols), sc = 320 / tp.w;
      th.style.display = 'block';
      th.style.width = '320px'; th.style.height = Math.round(h * sc) + 'px';
      th.style.backgroundImage = 'url("' + tp.url(tile) + '")';
      th.style.backgroundSize = Math.round(tp.cols * tp.w * sc) + 'px ' + Math.round(tp.rows * h * sc) + 'px';
      th.style.backgroundPosition = Math.round(-x * tp.w * sc) + 'px ' + Math.round(-y * h * sc) + 'px';
      preloadTrick(tile + 1);
      return;
    }
    var c = chapterAt(t);
    if (c && c.image) {
      th.style.display = 'block'; th.style.width = '320px'; th.style.height = '180px';
      th.style.backgroundImage = 'url("' + c.image + '")'; th.style.backgroundSize = 'cover'; th.style.backgroundPosition = 'center';
      return;
    }
    th.style.display = 'none';
  }

  /* ================= Legendas online (OpenSubtitles) ================= */
  function openOnlineSubs() {
    var item = st.item;
    openPanel(T("Legendas online"), function (body) {
      if (!P.opensubs.enabled()) {
        body.appendChild(P.el('div.panel-empty', { text: T("Para buscar legendas, crie uma chave gratuita em opensubtitles.com/consumers e coloque em Configurações › Contas e chaves (ou no arquivo chaves.json antes de instalar).") }));
        return;
      }
      var res = st.osResults && st.osResults.item === item ? st.osResults : null;
      if (!res) {
        body.appendChild(P.el('div.panel-empty', { text: T("Buscando no OpenSubtitles…") }));
        P.opensubs.search(item).then(function (list) { st.osResults = { item: item, list: list, info: list.searchInfo || '' }; })
          .catch(function (e) { st.osResults = { item: item, list: [], error: e.message || String(e) }; })
          .then(function () { if (st.panel && st.panel.title === T("Legendas online")) rebuildPanel(); });
        return;
      }
      if (res.info) body.appendChild(P.el('div.panel-note', { text: T("Busca: {0}", res.info) }));
      if (res.error) {
        body.appendChild(P.el('div.panel-empty', { text: T("Erro: {0}", res.error) }));
        choice(body, 'retry', T("Tentar novamente"), null, false, function () { st.osResults = null; rebuildPanel(); }, 'accent');
        return;
      }
      if (!res.list.length) {
        body.appendChild(P.el('div.panel-empty', { text: T("Nenhuma legenda encontrada para este vídeo.") }));
        choice(body, 'retry', T("Tentar novamente"), null, false, function () { st.osResults = null; rebuildPanel(); }, 'accent');
        return;
      }
      res.list.slice(0, 40).forEach(function (r, i) {
        var sub = [P.langName(P.opensubs.langKey(r.lang)) + (/pt-pt/i.test(r.lang) ? T(" (PT)") : /pt-br/i.test(r.lang) ? T(" (BR)") : ''),
          r.hashMatch ? T("✓ sincronia exata") : (r.sameRelease ? T("≈ mesma versão do arquivo") : ''), r.downloads ? T("{0} downloads", r.downloads) : '', r.hi ? T("p/ surdos") : '', r.ai ? T("tradução automática") : ''].filter(Boolean).join(' · ');
        choice(body, 'os' + i, r.release || r.fileName, sub, false, function () { downloadOnline(item, r); }, r.hashMatch ? 'match' : '');
      });
    });
  }
  function downloadOnline(item, r, automatic) {
    if (!automatic) P.toast(T("Baixando legenda…"));
    P.opensubs.download(r).then(function (res) {
      var lang = P.opensubs.langKey(r.lang);
      var base = P.stripExt(item.fileName || item.title || 'legenda');
      var fname = base + '.' + P.opensubs.langSuffix(r.lang) + '.srt';
      var d = { label: T("{0} (baixada)", fname), lang: lang, hint: 'srt', load: function () { return res.text; } };
      item.externalSubs = item.externalSubs || [];
      item.externalSubs.push(d);
      if (st.item === item) {
        if (!automatic) closePanel(true);
        selectExternal(item.externalSubs.length - 1, automatic);
        if (automatic) P.toast(T("Legenda em {0} baixada automaticamente{1}", P.langName(lang), r.hashMatch ? T(" (feita para este arquivo exato)") : ''), 5000);
      }
      if (item.saveSub) item.saveSub(fname, res.text).then(function () { P.toast(T("Legenda salva no pendrive ao lado do vídeo"), 3500); }).catch(function () { P.opensubs.cachePut(item.id, { name: fname, lang: lang, text: res.text }); });
      else P.opensubs.cachePut(item.id, { name: fname, lang: lang, text: res.text });
      if (res.remaining !== undefined && res.remaining !== null) setTimeout(function () { P.toast(T("Downloads restantes hoje no OpenSubtitles: {0}", res.remaining)); }, 3800);
    }).catch(function (e) { if (!automatic) P.ui.alert(T("Não foi possível baixar"), e.message || String(e)); });
  }

  /* ================= Timer de desligamento ================= */
  var sleep = { mode: 'off', endsAt: 0, timer: null, warned: false };
  function sleepLeft() { return Math.max(0, sleep.endsAt - Date.now()); }
  function fmtMin(v) { var h = Math.floor(v / 60), m = v % 60; return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m ? T("{0} min", m) : ''); }
  function setSleep(mode, minutes) {
    clearInterval(sleep.timer); sleep.warned = false; hideSleepWarn();
    sleep.mode = mode;
    if (mode === 'time') {
      sleep.endsAt = Date.now() + minutes * 60000;
      sleep.timer = setInterval(sleepTick, 1000);
      P.toast(T("O app desliga em {0} (às {1})", fmtMin(minutes), P.fmtClock(new Date(sleep.endsAt))));
    } else if (mode === 'end') P.toast(T("O app fecha quando este vídeo terminar"));
    else P.toast(T("Timer de desligamento cancelado"));
    sleepBadge();
  }
  function sleepBadge() {
    if (!ui.sleepBadge) return;
    var txt = sleep.mode === 'time' ? T("⏾ {0} min", Math.max(1, Math.ceil(sleepLeft() / 60000))) : sleep.mode === 'end' ? T("⏾ fim do vídeo") : '';
    ui.sleepBadge.textContent = txt;
    ui.sleepBadge.style.display = txt ? '' : 'none';
  }
  function sleepTick() {
    sleepBadge();
    if (sleep.mode !== 'time') return;
    var left = sleepLeft();
    if (left <= 60000 && !sleep.warned) { sleep.warned = true; showSleepWarn(); }
    if (sleep.warned && ui.sleepCount) ui.sleepCount.textContent = T("Desligando em {0} s", Math.ceil(left / 1000));
    if (left <= 0) sleepFire();
  }
  function showSleepWarn() {
    var w = ui.sleepWarn;
    w.innerHTML = '';
    w.appendChild(P.el('div.nu-label', { text: T("Timer de desligamento") }));
    ui.sleepCount = P.el('div.nu-title', { text: T("Desligando em 60 s") });
    w.appendChild(ui.sleepCount);
    w.appendChild(P.el('div.nu-count', { text: T("O vídeo será pausado e a posição salva.") }));
    var more = P.el('div.btn.primary.focusable', { text: T("+15 minutos") }); more._activate = function () { setSleep('time', 15); };
    var now = P.el('div.btn.focusable', { text: T("Desligar agora") }); now._activate = sleepFire;
    var cancel = P.el('div.btn.focusable', { text: T("Cancelar") }); cancel._activate = function () { setSleep('off'); };
    w.appendChild(P.el('div.nu-actions', null, [more, now, cancel]));
    w.classList.remove('hidden');
    if (st.active) { hideOsd(); closePanel(true); }
    P.nav.pushScope(w, more);
  }
  function hideSleepWarn() {
    if (!ui.sleepWarn || ui.sleepWarn.classList.contains('hidden')) return;
    ui.sleepWarn.classList.add('hidden');
    P.nav.popScope(ui.sleepWarn);
  }
  function sleepFire() {
    clearInterval(sleep.timer); sleep.mode = 'off'; hideSleepWarn(); sleepBadge();
    if (st.active && st.engineOpen) {
      if (st.playing) { engine.pause(); st.playing = false; }
      reportProgress(true);
      if (st.item && st.item.onStop) { try { st.item.onStop(estTimeReal(), false); } catch (e) { } }
    }
    if (st.active) close();
    setTimeout(function () {
      try { tizen.application.getCurrentApplication().exit(); } catch (e) { P.toast(T("Timer de desligamento: app encerrado")); }
    }, 500);
  }
  function openSleepPanel() {
    openPanel(T("Timer de desligamento"), function (body) {
      if (sleep.mode === 'time') body.appendChild(P.el('div.panel-note', { text: T("Ativo: desliga às {0} (faltam {1}).", P.fmtClock(new Date(sleep.endsAt)), P.fmtTime(sleepLeft())) }));
      choice(body, 'off', T("Desligado"), null, sleep.mode === 'off', function () { setSleep('off'); rebuildPanel(); });
      choice(body, 'end', T("Ao terminar este vídeo"), st.index + 1 < st.queue.length ? T("Não passa para o próximo episódio") : null, sleep.mode === 'end', function () { setSleep('end'); closePanel(); });
      [15, 30, 45, 60, 90, 120].forEach(function (m) {
        choice(body, 'm' + m, fmtMin(m), T("Até {0}", P.fmtClock(new Date(Date.now() + m * 60000))), false, function () { setSleep('time', m); closePanel(); });
      });
      section(body, T("Tempo personalizado"));
      var row = P.ui.rangeRow({
        key: 'custom', label: T("Desligar em"), min: 5, max: 480, step: 5, accel: true,
        get: function () { return S.get('sleepCustom'); }, set: function (v) { S.set('sleepCustom', v); },
        fmt: function (v) { return fmtMin(v) + ' · ' + P.fmtClock(new Date(Date.now() + v * 60000)); },
        hint: T("◀ ▶ ajustam (segure para acelerar) · OK inicia")
      });
      row._activate = function () { setSleep('time', S.get('sleepCustom')); closePanel(); };
      body.appendChild(row);
      body.appendChild(P.el('div.panel-note', { text: T("Ao fim do tempo o vídeo é pausado, a posição é salva e o app fecha. A Samsung não permite que apps desliguem a TV; para isso use também o \"Desligamento automático\" da TV.") }));
    });
  }

  /* ---------------- Teclas ---------------- */
  function handleKey(name) {
    if (!st.active) return false;
    var focused = P.nav.current();

    if (!ui.next.classList.contains('hidden')) {
      if (name === 'Back') { hideNextUp(); stop(); return true; }
      return false; // navegação/enter normais nos botões
    }
    if (st.qs) {
      if (name === 'Enter') { qsMark(); return true; }
      if (name === 'Left') { qsGoto(st.qs.idx - 1); return true; }
      if (name === 'Right') { qsGoto(st.qs.idx + 1); return true; }
      if (name === 'Back' || name === 'Yellow') { qsClose(); P.toast(T("Sincronia rápida cancelada")); return true; }
      if (name === 'PlayPause' || name === 'Play' || name === 'Pause') { togglePause(); hideOsd(); return true; }
      return true;
    }
    if (ui.sleepWarn && !ui.sleepWarn.classList.contains('hidden')) {
      if (name === 'Back') { setSleep('off'); return true; }
      return false;
    }
    if (st.panel) {
      if (name === 'Back' || name === 'Red' && st.panel.title === T("Legendas") || name === 'Green' && st.panel.title === T("Áudio") || name === 'Blue' && st.panel.title === T("Informações")) { closePanel(); return true; }
      if (name === 'Left' && !(focused && focused._onKey)) { closePanel(); return true; }
      return false;
    }
    if (!st.engineOpen) { if (name === 'Back') { close(); return true; } return false; }

    switch (name) {
      case 'Back':
        if (st.scrub !== null) { cancelScrub(); return true; }
        if (skipVisible() && !osdVisible()) { if (st.curSeg) st.curSeg.dismissed = true; hideSkip(); return true; }
        if (st.trick) { stopTrick(); if (!st.playing) engine.play(); st.playing = true; setPPIcon(); return true; }
        if (osdVisible()) { hideOsd(); return true; }
        stop(); return true;
      case 'PlayPause': togglePause(); return true;
      case 'Play': if (st.trick) { stopTrick(); setPPIcon(); } else if (!st.playing) togglePause(); return true;
      case 'Pause': if (st.playing) togglePause(); return true;
      case 'Stop': stop(); return true;
      case 'FastForward': trick(1); return true;
      case 'Rewind': trick(-1); return true;
      case 'ChannelUp': if (st.chapters.length > 1 && chapterJump(1)) return true; /* falls through */
      case 'Next': if (st.index + 1 < st.queue.length) playIndex(st.index + 1); else jump(S.get('seekStep') * 6000); return true;
      case 'ChannelDown': if (st.chapters.length > 1 && chapterJump(-1)) return true; /* falls through */
      case 'Prev':
        if (estTimeReal() > 10000 || st.index === 0) { seekTo(0); showOsd(); } else playIndex(st.index - 1); return true;
      case 'Red': case 'Caption': openSubsPanel(); return true;
      case 'Green': openAudioPanel(); return true;
      case 'Yellow': if (st.sub.mode === 'external' || st.sub.mode === 'embedded') startQuickSync(); else cycleDisplayMode(); return true;
      case 'Blue': case 'Info': openInfoPanel(); return true;
      case 'Tools': case 'Menu': openSubsPanel(); return true;
      case 'JumpBack': jump(-S.get('seekStep') * 1000); return true;
      case 'JumpFwd': jump(S.get('seekStep') * 1000); return true;
      case 'SubDelayMinus': case 'SubDelayPlus':
        if (st.sub.mode !== 'external' && st.sub.mode !== 'embedded') { P.toast(T("Nenhuma legenda ativa")); return true; }
        setSubOffset(st.sync.offset + (name === 'SubDelayPlus' ? 100 : -100));
        P.toast(T("Legenda: {0}", Math.abs(st.sync.offset) < 50 ? T("sem atraso") : (st.sync.offset > 0 ? T("atrasada ") : T("adiantada ")) + fmtSec(st.sync.offset)), 1200);
        return true;
      case 'Timer': openSleepPanel(); return true;
      case 'Help': P.input.showHelp(); return true;
    }
    if (/^Digit\d$/.test(name)) {
      var n = +name.slice(5), d = st.duration || engine.duration();
      if (d) { seekTo(d * n / 10); showOsd(); P.toast(T("Indo para {0}%", n * 10)); }
      return true;
    }
    if (!osdVisible()) {
      if (name === 'Left' || name === 'Right') { scrubStep(name === 'Left' ? -1 : 1); return true; }
      if (name === 'Enter') { if (skipVisible()) skipSegment(); else togglePause(); return true; }
      if (name === 'Up') { showOsd(ui.progress); return true; }
      if (name === 'Down') { showOsd(ui.btn_pp); return true; }
      return true;
    }
    // OSD visível: navegação normal; reinicia o temporizador
    armOsdTimer();
    if (name === 'Down' && focused && focused.classList.contains('osd-btn')) { hideOsd(); return true; }
    return false;
  }

  document.addEventListener('visibilitychange', function () {
    if (!st.active || !engine || !st.engineOpen) return;
    if (document.hidden) { reportProgress(true); engine.suspend(); }
    else { engine.restore(); }
  });

  P.player = {
    open: open,
    stop: stop,
    reopen: reopen,
    handleKey: handleKey,
    isActive: function () { return st.active; },
    /* legenda sendo lida em segundo plano: recarrega as falas novas na tela */
    refreshSubs: function (path) {
      if (!st.active || !st.item || !st.item.ref || st.item.ref.path !== path || st.sub.mode !== 'external') return;
      var d = (st.item.externalSubs || [])[st.sub.index];
      if (d && d.cues && d._shown !== d.cues) { d._shown = d.cues; renderer.load(d.cues); }
    },
    /* legendas .srt geradas em segundo plano para o vídeo que está tocando */
    addSubs: function (path, descs) {
      if (!st.active || !st.item || !st.item.ref || st.item.ref.path !== path || !descs.length) return;
      var ext = st.item.externalSubs || (st.item.externalSubs = []);
      var added = 0;
      descs.forEach(function (d) {
        var k = -1;
        ext.forEach(function (x, i) { if (x.label === d.label) k = i; });
        if (k < 0) { ext.push(d); added++; } else if (ext[k] !== d && !(st.sub.mode === 'external' && st.sub.index === k)) ext[k] = d;
      });
      if (!added) return;
      var prefS = S.get('subLang'), mode = S.get('subAuto');
      var cur = st.sub.mode === 'external' ? ext[st.sub.index] : null;
      var idle = st.sub.mode === 'off' || (cur && cur.mp4Embedded && !(cur.cues && cur.cues.length));
      var audioLang = '';
      try { var au = engine.tracks().audio.filter(function (a) { return a.selected; })[0]; audioLang = au ? P.langKey(au.lang) : ''; } catch (e) { }
      var want = mode === 'always' || (mode === 'smart' && audioLang !== prefS);
      var pick = descs.filter(function (d) { return P.langKey(d.lang) === prefS && !d.forced; })[0] ||
        (descs.every(function (d) { return !d.lang; }) ? descs.filter(function (d) { return !d.forced; })[0] : null);
      if (idle && want && pick) { selectExternal(ext.indexOf(pick), true); P.toast(T("Legenda pronta: {0}", pick.label), 4000); }
      else P.toast(descs.some(function (d) { return d.live; }) ? T("Legendas do MP4 carregando — já aparecem no menu de legendas") : T("Legenda do MP4 pronta — está no menu de legendas"), 4500);
      if (st.panel) rebuildPanel();
    },
    current: function () { return st.item; },
    position: function () { return estTimeReal(); },
    rebuildPanel: rebuildPanel,
    /* seleciona a k-ésima faixa de áudio reportada pelo motor (usado pelo Jellyfin em reprodução direta) */
    selectAudioOrdinal: function (k) {
      if (!engine) return false;
      var a = engine.tracks().audio[k];
      return a ? engine.selectTrack('AUDIO', a.index) : false;
    },
    subsReload: function () {
      if (st.sub.mode === 'external') { var d = st.item.externalSubs[st.sub.index]; if (d) d.cues = null; selectExternal(st.sub.index, true); }
    }
  };
})();
