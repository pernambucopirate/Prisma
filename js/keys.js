/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Teclas do controle remoto Samsung + equivalentes no teclado (para testes no PC) */
(function () {
  'use strict';
  var WANTED = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind',
    'MediaTrackNext', 'MediaTrackPrevious', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    'ChannelUp', 'ChannelDown', 'Info', 'Caption', 'Menu', 'Tools',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

  var byCode = {
    37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 13: 'Enter',
    10009: 'Back', 8: 'Back', 27: 'Back', 10182: 'Exit',
    10252: 'PlayPause', 415: 'Play', 19: 'Pause', 413: 'Stop', 417: 'FastForward', 412: 'Rewind',
    10233: 'Next', 10232: 'Prev', 427: 'ChannelUp', 428: 'ChannelDown',
    403: 'Red', 404: 'Green', 405: 'Yellow', 406: 'Blue', 457: 'Info', 10221: 'Caption', 18: 'Menu', 10135: 'Tools',
    // teclado do PC
    32: 'PlayPause', 83: 'Stop', 70: 'FastForward', 82: 'Rewind', 78: 'Next', 80: 'Prev',
    33: 'ChannelUp', 34: 'ChannelDown', 112: 'Red', 113: 'Green', 114: 'Yellow', 115: 'Blue', 73: 'Info'
  };
  for (var d = 0; d <= 9; d++) { byCode[48 + d] = 'Digit' + d; byCode[96 + d] = 'Digit' + d; }

  var NAME_MAP = {
    MediaPlayPause: 'PlayPause', MediaPlay: 'Play', MediaPause: 'Pause', MediaStop: 'Stop',
    MediaFastForward: 'FastForward', MediaRewind: 'Rewind', MediaTrackNext: 'Next', MediaTrackPrevious: 'Prev',
    ColorF0Red: 'Red', ColorF1Green: 'Green', ColorF2Yellow: 'Yellow', ColorF3Blue: 'Blue',
    ChannelUp: 'ChannelUp', ChannelDown: 'ChannelDown', Info: 'Info', Caption: 'Caption', Menu: 'Menu', Tools: 'Tools'
  };

  P.keys = {
    register: function () {
      if (!(window.tizen && tizen.tvinputdevice)) return;
      try {
        var supported = tizen.tvinputdevice.getSupportedKeys();
        var names = [];
        supported.forEach(function (k) {
          if (WANTED.indexOf(k.name) >= 0) {
            names.push(k.name);
            byCode[k.code] = NAME_MAP[k.name] || ('Digit' + k.name);
          }
        });
        if (tizen.tvinputdevice.registerKeyBatch) tizen.tvinputdevice.registerKeyBatch(names);
        else names.forEach(function (n) { tizen.tvinputdevice.registerKey(n); });
      } catch (e) { console.warn('registro de teclas falhou', e); }
    },
    name: function (ev) {
      if (ev.key === 'MediaPlayPause') return 'PlayPause';
      return byCode[ev.keyCode] || null;
    }
  };
})();
