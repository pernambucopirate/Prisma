/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Configurações persistentes */
(function () {
  'use strict';
  /* idioma de legenda/áudio inicial = idioma da interface */
  var UI3 = { 'pt-BR': 'por', en: 'eng', es: 'spa', 'zh-CN': 'chi', hi: 'hin', fr: 'fre', ar: 'ara', bn: 'ben', ru: 'rus', ur: 'urd' }[P.i18n.code] || 'eng';
  var DEFAULTS = {
    // Legendas
    subFont: 'sans',          // sans | serif | mono | condensed | rounded
    subSize: 54,              // px (tela 1080p)
    subColor: '#FFFFFF',
    subOutlineColor: '#000000',
    subOutline: 3,            // px de contorno
    subShadow: 2,             // 0..4 intensidade da sombra
    subBgColor: '#000000',
    subBgOpacity: 0,          // 0..100
    subBold: true,
    subItalicTags: true,      // respeitar <i> da legenda
    subPosition: 7,           // % da margem inferior
    subLineHeight: 125,       // %
    subMaxWidth: 80,          // % da largura da tela
    subEncoding: 'auto',      // auto | utf-8 | windows-1252 | iso-8859-1 | utf-16le
    subUppercase: false,
    subLang: UI3,
    subAuto: 'smart',         // smart (só se áudio for outro idioma) | always | never
    // Áudio
    audioLang: UI3,
    audioFallback: UI3 === 'eng' ? 'por' : 'eng',
    skipUnsupportedAudio: true,
    // Reprodução
    displayMode: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO',
    seekStep: 10,
    resume: 'ask',            // ask | always | never
    autoNext: true,
    autoNextDelay: 8,
    mode4k: true,
    osdTimeout: 5,
    bufferSecs: 0,            // 0 = padrão do player
    showClockInOsd: true,
    // Navegação
    usbSort: 'name',          // name | date | size
    showHidden: false,
    jfDirect: 'auto',         // auto | direct | transcode
    // Novos (1.1)
    skipSegments: 'button',   // button | auto | off
    folderView: 'posters',    // posters | list
    liteMode: false,
    maxQuality: true,         // streams começam na maior qualidade
    sleepCustom: 50,          // minutos do timer personalizado
    autoSubDownload: 'hash',  // hash (só sincronia exata) | best | off
    autoFps: true,
    smartResume: true,        // volta alguns segundos ao continuar, conforme o tempo longe            // corrige legenda de versão 25/23,976 qps sozinho
    userName: '',             // aparece na saudação da tela inicial
    tmdbKey: '', osApiKey: '', osUser: '', osPass: ''
  };

  var data = Object.assign({}, DEFAULTS, P.store.get('settings', {}));
  var listeners = [];

  P.settings = {
    DEFAULTS: DEFAULTS,
    get: function (k) { return data[k]; },
    set: function (k, v) {
      data[k] = v;
      P.store.set('settings', data);
      listeners.forEach(function (fn) { try { fn(k, v); } catch (e) { console.error(e); } });
    },
    reset: function (prefix) {
      Object.keys(DEFAULTS).forEach(function (k) { if (!prefix || k.indexOf(prefix) === 0) data[k] = DEFAULTS[k]; });
      P.store.set('settings', data);
      listeners.forEach(function (fn) { fn('*'); });
    },
    onChange: function (fn) { listeners.push(fn); },
    all: function () { return data; }
  };

  /* Chaves de API: o que foi digitado na TV tem prioridade; senão vale o arquivo chaves.json do pacote */
  var fileKeys = {};
  var MAP = { tmdbKey: 'tmdb', osApiKey: 'opensubtitles_api_key', osUser: 'opensubtitles_usuario', osPass: 'opensubtitles_senha' };
  P.cred = function (k) { return String(data[k] || fileKeys[MAP[k]] || '').trim(); };
  P.credFromFile = function (k) { return !data[k] && !!fileKeys[MAP[k]]; };
  P.loadKeyFile = function () {
    return new Promise(function (resolve) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', 'chaves.json', true);
        x.onload = function () { try { fileKeys = JSON.parse(x.responseText) || {}; } catch (e) { fileKeys = {}; } resolve(); };
        x.onerror = function () { resolve(); };
        x.send();
      } catch (e) { resolve(); }
    });
  };
})();
