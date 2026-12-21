/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Motores de reprodução: AVPlay (decodificador de hardware da TV: 4K, HDR10/HDR10+/HLG, HEVC, AV1, VP9)
 * e HTML5 <video> (apenas para testar a interface num navegador de PC). Mesma interface nos dois. */
(function () {
  'use strict';

  var ERRORS = {
    PLAYER_ERROR_NOT_SUPPORTED_FILE: T("Formato de arquivo não suportado pela TV."),
    PLAYER_ERROR_NOT_SUPPORTED_FORMAT: T("Codec ou formato não suportado pela TV."),
    PLAYER_ERROR_INVALID_URI: T("Endereço inválido ou arquivo não encontrado."),
    PLAYER_ERROR_CONNECTION_FAILED: T("Falha de conexão com a fonte do vídeo."),
    PLAYER_ERROR_INVALID_OPERATION: T("Operação inválida no player."),
    PLAYER_ERROR_SEEK_FAILED: T("Não foi possível avançar para esse ponto."),
    PLAYER_ERROR_GENEREIC: T("Erro genérico do player."),
    PLAYER_ERROR_GENERIC: T("Erro genérico do player."),
    PLAYER_ERROR_NETWORK_UNREACHABLE: T("Rede indisponível."),
    PLAYER_ERROR_NO_SUCH_FILE: T("Arquivo não encontrado."),
    PLAYER_ERROR_FILE_NOT_FOUND: T("Arquivo não encontrado."),
    PLAYER_ERROR_INVALID_STATE: T("Estado inválido do player."),
    PLAYER_ERROR_DRM: T("Conteúdo protegido por DRM."),
    PLAYER_ERROR_NOT_SUPPORTED_AUDIO_CODEC: T("Codec de áudio não suportado (ex.: DTS/TrueHD)."),
    PLAYER_ERROR_NOT_SUPPORTED_VIDEO_CODEC: T("Codec de vídeo não suportado."),
    PLAYER_ERROR_NONE: ''
  };
  function errMsg(e) {
    var k = (e && (e.name || e.code || e.message)) || String(e);
    return ERRORS[k] || (T("Erro: {0}", k));
  }
  function parseExtra(s) {
    if (!s) return {};
    if (typeof s === 'object') return s;
    try { return JSON.parse(s); } catch (e) {
      // alguns firmwares devolvem "chave:valor,chave:valor"
      var o = {}; String(s).split(/[,;]/).forEach(function (p) { var kv = p.split(':'); if (kv.length > 1) o[kv[0].trim()] = kv.slice(1).join(':').trim(); }); return o;
    }
  }
  P.parseExtra = parseExtra;

  /* ================= AVPlay ================= */
  function AVPlayEngine() {
    this.av = webapis.avplay;
    this.cb = function () { };
    this.seeking = false;
    this.pendingSeek = null;
    this.speed = 1;
  }
  AVPlayEngine.prototype.name = 'AVPlay';
  AVPlayEngine.prototype.open = function (url, opts, cb) {
    var av = this.av, self = this;
    this.cb = cb;
    this.speed = 1;
    try { av.stop(); } catch (e) { }
    try { av.close(); } catch (e) { }
    av.open(url);
    av.setListener({
      onbufferingstart: function () { cb('buffering', 'start'); },
      onbufferingprogress: function (p) { cb('buffering', p); },
      onbufferingcomplete: function () { cb('buffering', 'end'); },
      oncurrentplaytime: function (t) { cb('time', t); },
      onstreamcompleted: function () { cb('ended'); },
      onerror: function (type) { cb('error', errMsg(type)); },
      onevent: function (type, data) { cb('event', type, data); },
      onsubtitlechange: function (duration, text) { cb('subtitle', text, duration); },
      ondrmevent: function () { }
    });
    av.setDisplayRect(0, 0, 1920, 1080);
    try { av.setDisplayMethod(opts.displayMode || 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO'); } catch (e) { }
    var streaming = /^https?:/i.test(url);
    if (streaming && opts.mode4k) { try { av.setStreamingProperty('SET_MODE_4K', 'TRUE'); } catch (e) { } }
    // streams adaptativos: começa na maior qualidade e ignora a pior (evita os primeiros segundos borrados)
    if (streaming && opts.maxQuality && /\.(m3u8|mpd)(\?|$)|\/manifest/i.test(url)) {
      try { av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST|SKIPBITRATE=LOWEST'); } catch (e) { }
    }
    if (opts.bufferSecs > 0) {
      try {
        av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', opts.bufferSecs);
        av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', Math.max(3, opts.bufferSecs));
      } catch (e) { }
    }
    av.prepareAsync(function () {
      var start = opts.startMs || 0;
      var go = function () { try { av.play(); cb('ready'); } catch (e) { cb('error', errMsg(e)); } };
      if (start > 0) {
        try { av.seekTo(start, go, function () { go(); setTimeout(function () { self.seek(start); }, 600); }); }
        catch (e) { go(); setTimeout(function () { self.seek(start); }, 600); }
      } else go();
    }, function (e) { cb('error', errMsg(e)); });
  };
  AVPlayEngine.prototype.play = function () {
    try {
      if (this.speed !== 1) { this.av.setSpeed(1); this.speed = 1; }
      this.av.play();
    } catch (e) { }
  };
  AVPlayEngine.prototype.pause = function () { try { this.av.pause(); } catch (e) { } };
  AVPlayEngine.prototype.isPaused = function () { return this.state() === 'PAUSED'; };
  AVPlayEngine.prototype.state = function () { try { return this.av.getState(); } catch (e) { return 'NONE'; } };
  AVPlayEngine.prototype.time = function () { try { return this.av.getCurrentTime(); } catch (e) { return 0; } };
  AVPlayEngine.prototype.duration = function () { try { return this.av.getDuration(); } catch (e) { return 0; } };
  /* Busca com três tentativas: seekTo → jumpForward/jumpBackward → aviso ao player (que reabre na posição).
   * Antes, se o seekTo da TV não respondia (comum em streams HTTP/HLS do Jellyfin), a trava "seeking"
   * ficava presa e todos os avanços/retrocessos seguintes eram ignorados. */
  AVPlayEngine.prototype.seek = function (ms) {
    var self = this, av = this.av;
    ms = Math.max(0, Math.floor(ms));
    if (this.seeking) { this.pendingSeek = ms; return; }
    this.seeking = true;
    var from = this.time();
    var finished = false, dog = null;
    var finish = function (ok) {
      if (finished) return;
      finished = true; clearTimeout(dog);
      self.seeking = false;
      if (self.pendingSeek !== null) { var p = self.pendingSeek; self.pendingSeek = null; self.seek(p); return; }
      self.cb(ok ? 'seeked' : 'seekfail', ms);
    };
    var tryJump = function () {
      if (finished) return;
      clearTimeout(dog);
      dog = setTimeout(function () { finish(false); }, 10000);
      try {
        var cur = self.time() || from, delta = Math.round(ms - cur);
        if (Math.abs(delta) < 500) { finish(true); return; }
        if (delta > 0) av.jumpForward(delta, function () { finish(true); }, function () { finish(false); });
        else av.jumpBackward(-delta, function () { finish(true); }, function () { finish(false); });
      } catch (e) { finish(false); }
    };
    dog = setTimeout(tryJump, 10000);
    try { av.seekTo(ms, function () { finish(true); }, tryJump); } catch (e) { tryJump(); }
  };
  AVPlayEngine.prototype.setSpeed = function (s) {
    try { this.av.setSpeed(s); this.speed = s; return true; } catch (e) { return false; }
  };
  AVPlayEngine.prototype.setDisplayMode = function (m) { try { this.av.setDisplayMethod(m); return true; } catch (e) { return false; } };
  AVPlayEngine.prototype.tracks = function () {
    var out = { audio: [], text: [], video: [] }, cur = {};
    try {
      (this.av.getCurrentStreamInfo() || []).forEach(function (s) { cur[s.type] = s.index; });
    } catch (e) { }
    try {
      (this.av.getTotalTrackInfo() || []).forEach(function (t) {
        var x = parseExtra(t.extra_info), entry = { index: t.index, extra: x };
        if (t.type === 'AUDIO') {
          entry.lang = x.language || x.track_lang || x.lang || '';
          entry.codec = String(x.fourCC || x.codec || '').trim();
          entry.channels = +(x.channels || 0);
          entry.selected = cur.AUDIO === t.index;
          out.audio.push(entry);
        } else if (t.type === 'TEXT') {
          entry.lang = x.track_lang || x.language || x.lang || x.Language || '';
          entry.codec = String(x.fourCC || x.subtitle_type || x.codec || '').trim();
          entry.selected = cur.TEXT === t.index;
          out.text.push(entry);
        } else if (t.type === 'VIDEO') {
          out.video.push(entry);
        }
      });
    } catch (e) { }
    return out;
  };
  AVPlayEngine.prototype.selectTrack = function (type, index) {
    try { this.av.setSelectTrack(type, index); return true; } catch (e) { return false; }
  };
  AVPlayEngine.prototype.silentSubtitle = function (on) { try { this.av.setSilentSubtitle(!!on); } catch (e) { } };
  AVPlayEngine.prototype.subtitleOffset = function (ms) { try { this.av.setSubtitlePosition(ms); return true; } catch (e) { return false; } };
  AVPlayEngine.prototype.streamInfo = function () {
    var info = {};
    try {
      (this.av.getCurrentStreamInfo() || []).forEach(function (s) { info[s.type] = parseExtra(s.extra_info); });
    } catch (e) { }
    return info;
  };
  AVPlayEngine.prototype.suspend = function () { try { this.av.suspend(); } catch (e) { } };
  AVPlayEngine.prototype.restore = function () { try { this.av.restore(); } catch (e) { } };
  AVPlayEngine.prototype.close = function () {
    try { this.av.stop(); } catch (e) { }
    try { this.av.close(); } catch (e) { }
  };

  /* ================= HTML5 (teste no PC) ================= */
  function HTML5Engine() {
    this.v = document.getElementById('html5-video');
    this.cb = function () { };
    this.bound = false;
  }
  HTML5Engine.prototype.name = 'HTML5';
  HTML5Engine.prototype.open = function (url, opts, cb) {
    var v = this.v, self = this;
    this.cb = cb;
    v.style.display = 'block';
    if (!this.bound) {
      this.bound = true;
      v.addEventListener('timeupdate', function () { self.cb('time', v.currentTime * 1000); });
      v.addEventListener('waiting', function () { self.cb('buffering', 'start'); });
      v.addEventListener('playing', function () { self.cb('buffering', 'end'); });
      v.addEventListener('ended', function () { self.cb('ended'); });
      v.addEventListener('seeked', function () { self.cb('seeked', v.currentTime * 1000); });
      v.addEventListener('error', function () { self.cb('error', T("Formato não suportado neste navegador.")); });
    }
    v.src = url;
    v.onloadedmetadata = function () {
      if (opts.startMs) v.currentTime = opts.startMs / 1000;
      var p = v.play(); if (p && p.catch) p.catch(function () { });
      cb('ready');
    };
    v.load();
  };
  HTML5Engine.prototype.play = function () { this.v.playbackRate = 1; var p = this.v.play(); if (p && p.catch) p.catch(function () { }); };
  HTML5Engine.prototype.pause = function () { this.v.pause(); };
  HTML5Engine.prototype.isPaused = function () { return this.v.paused; };
  HTML5Engine.prototype.state = function () { return !this.v.src ? 'NONE' : this.v.paused ? 'PAUSED' : 'PLAYING'; };
  HTML5Engine.prototype.time = function () { return this.v.currentTime * 1000; };
  HTML5Engine.prototype.duration = function () { return isFinite(this.v.duration) ? this.v.duration * 1000 : 0; };
  HTML5Engine.prototype.seek = function (ms) { this.v.currentTime = Math.max(0, ms / 1000); };
  HTML5Engine.prototype.setSpeed = function (s) { if (s > 0) { this.v.playbackRate = s; return true; } return false; };
  HTML5Engine.prototype.setDisplayMode = function (m) {
    this.v.style.objectFit = m === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'fill' : 'contain'; return true;
  };
  HTML5Engine.prototype.tracks = function () {
    var out = { audio: [], text: [], video: [] }, at = this.v.audioTracks;
    if (at) for (var i = 0; i < at.length; i++) out.audio.push({ index: i, lang: at[i].language, codec: '', channels: 0, selected: at[i].enabled, extra: {} });
    return out;
  };
  HTML5Engine.prototype.selectTrack = function (type, index) {
    var at = this.v.audioTracks;
    if (type === 'AUDIO' && at) { for (var i = 0; i < at.length; i++) at[i].enabled = i === index; return true; }
    return false;
  };
  HTML5Engine.prototype.silentSubtitle = function () { };
  HTML5Engine.prototype.subtitleOffset = function () { return false; };
  HTML5Engine.prototype.streamInfo = function () {
    return { VIDEO: { Width: this.v.videoWidth, Height: this.v.videoHeight, fourCC: 'HTML5' } };
  };
  HTML5Engine.prototype.suspend = function () { this.v.pause(); };
  HTML5Engine.prototype.restore = function () { };
  HTML5Engine.prototype.close = function () { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); this.v.style.display = 'none'; };

  P.createEngine = function () { return P.hasAVPlay ? new AVPlayEngine() : new HTML5Engine(); };
})();
