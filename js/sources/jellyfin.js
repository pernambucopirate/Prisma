/* Prisma Player — SPDX-License-Identifier: GPL-3.0-or-later */
/* Fonte: servidor Jellyfin (também funciona com Emby, que usa a mesma API).
 * Reprodução direta sempre que possível (a TV decodifica HEVC/AV1/HDR10+ nativamente);
 * conversão só do áudio quando ele é DTS/TrueHD; vídeo só é convertido para legendas de imagem (PGS). */
(function () {
  'use strict';
  P.sources = P.sources || {};
  var VERSION = P.version;
  var UNSUPPORTED_AUDIO = P.tv.badAudioStart;
  var BURN_BITRATE = 16000000;
  var IMAGE_SUBS = /^(pgssub|pgs|hdmv_pgs_subtitle|dvdsub|dvd_subtitle|dvbsub|dvb_subtitle|vobsub|xsub)$/i;

  var session = P.store.get('jf', null);
  var deviceId = P.store.get('jfDevice', null);
  if (!deviceId) { deviceId = 'prisma-' + P.uuid(); P.store.set('jfDevice', deviceId); }

  function authHeader(token) {
    return 'MediaBrowser Client="Prisma Player", Device="Samsung TV", DeviceId="' + deviceId + '", Version="' + VERSION + '"' + (token ? ', Token="' + token + '"' : '');
  }
  function normServer(s) {
    s = String(s || '').trim().replace(/\/+$/, '');
    if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
    if (/^http:\/\/[^\/:]+$/i.test(s)) s += ':8096';
    return s;
  }

  var jf = P.sources.jellyfin = {
    session: function () { return session; },
    loggedIn: function () { return !!(session && session.token); },

    api: function (method, path, body, opts) {
      opts = opts || {};
      var srv = opts.server || session.server;
      return P.http(method, srv + path, {
        json: true, body: body, timeout: opts.timeout || 20000,
        headers: { 'Authorization': authHeader(opts.noToken ? null : session && session.token), 'Content-Type': 'application/json', 'Accept': 'application/json' }
      }).catch(function (e) {
        if (e.status === 401 && !opts.noToken) { P.toast(T("Sessão do Jellyfin expirou. Entre novamente.")); }
        throw e;
      });
    },

    login: function (server, user, pass) {
      server = normServer(server);
      return jf.api('GET', '/System/Info/Public', null, { server: server, noToken: true, timeout: 8000 }).then(function (info) {
        return jf.api('POST', '/Users/AuthenticateByName', { Username: user, Pw: pass }, { server: server, noToken: true }).then(function (r) {
          session = { server: server, token: r.AccessToken, userId: r.User.Id, userName: r.User.Name, serverName: (info && info.ServerName) || 'Jellyfin' };
          P.store.set('jf', session);
          P.store.set('jfLast', { server: server, user: user });
          return session;
        });
      }).catch(function (e) {
        if (e.status === 401) throw new Error(T("Usuário ou senha incorretos."));
        throw new Error(T("Não foi possível conectar a {0} ({1}).", server, e.message));
      });
    },
    logout: function () {
      if (session) jf.api('POST', '/Sessions/Logout').catch(function () { });
      session = null; P.store.del('jf');
    },

    img: function (item, type, h) {
      if (!session || !item) return '';
      type = type || 'Primary';
      var id = item.Id, tag = item.ImageTags && item.ImageTags[type];
      if (type === 'Primary' && !tag) {
        if (item.SeriesPrimaryImageTag && item.SeriesId) { id = item.SeriesId; tag = item.SeriesPrimaryImageTag; }
        else if (item.ParentThumbItemId && item.ParentThumbImageTag) { id = item.ParentThumbItemId; type = 'Thumb'; tag = item.ParentThumbImageTag; }
        else if (item.ImageTags && item.ImageTags.Thumb) { type = 'Thumb'; tag = item.ImageTags.Thumb; }
      }
      if (type === 'Backdrop') {
        if (item.BackdropImageTags && item.BackdropImageTags.length) tag = item.BackdropImageTags[0];
        else if (item.ParentBackdropItemId && item.ParentBackdropImageTags) { id = item.ParentBackdropItemId; tag = item.ParentBackdropImageTags[0]; }
        else return '';
        return session.server + '/Items/' + id + '/Images/Backdrop/0?fillWidth=1280&quality=80&tag=' + tag;
      }
      if (!tag) return '';
      return session.server + '/Items/' + id + '/Images/' + type + '?fillHeight=' + (h || 400) + '&quality=88&tag=' + tag;
    },

    views: function () { return jf.api('GET', '/Users/' + session.userId + '/Views').then(function (r) { return r.Items || []; }); },
    resume: function () {
      return jf.api('GET', '/Users/' + session.userId + '/Items/Resume?Limit=20&MediaTypes=Video&Fields=PrimaryImageAspectRatio,Overview&EnableImageTypes=Primary,Backdrop,Thumb')
        .then(function (r) { return r.Items || []; });
    },
    nextUp: function () {
      return jf.api('GET', '/Shows/NextUp?UserId=' + session.userId + '&Limit=20&Fields=PrimaryImageAspectRatio')
        .then(function (r) { return r.Items || []; });
    },
    latest: function (parentId) {
      return jf.api('GET', '/Users/' + session.userId + '/Items/Latest?Limit=24&ParentId=' + parentId + '&Fields=PrimaryImageAspectRatio');
    },
    items: function (parentId, start, opts) {
      opts = opts || {};
      var q = '/Users/' + session.userId + '/Items?ParentId=' + parentId + '&StartIndex=' + (start || 0) + '&Limit=120' +
        '&SortBy=' + (opts.sort || 'SortName') + '&SortOrder=' + (opts.order || 'Ascending') +
        '&Fields=PrimaryImageAspectRatio,ProductionYear,ChildCount,RecursiveItemCount' + (opts.recursive ? '&Recursive=true&IncludeItemTypes=' + opts.recursive : '');
      return jf.api('GET', q);
    },
    seasons: function (seriesId) {
      return jf.api('GET', '/Shows/' + seriesId + '/Seasons?UserId=' + session.userId + '&Fields=PrimaryImageAspectRatio').then(function (r) { return r.Items || []; });
    },
    episodes: function (seriesId, seasonId) {
      return jf.api('GET', '/Shows/' + seriesId + '/Episodes?UserId=' + session.userId + '&SeasonId=' + seasonId + '&Fields=Overview,PrimaryImageAspectRatio,MediaSources').then(function (r) { return r.Items || []; });
    },
    search: function (term) {
      return jf.api('GET', '/Users/' + session.userId + '/Items?searchTerm=' + encodeURIComponent(term) + '&IncludeItemTypes=Movie,Series,Episode,Video,MusicVideo&Recursive=true&Limit=60&Fields=PrimaryImageAspectRatio,ProductionYear')
        .then(function (r) { return r.Items || []; });
    },
    item: function (id) { return jf.api('GET', '/Users/' + session.userId + '/Items/' + id); },

    isPlayable: function (it) { return it.MediaType === 'Video' || /^(Movie|Episode|Video|MusicVideo|Trailer)$/.test(it.Type); },
    isFolder: function (it) { return it.IsFolder || /^(Series|Season|BoxSet|Folder|CollectionFolder|Playlist)$/.test(it.Type); },

    /* ---- Reprodução ---- */
    makeItem: function (it) {
      var title = it.Type === 'Episode' ? (it.SeriesName || it.Name) : it.Name;
      var subtitle = it.Type === 'Episode'
        ? P.epCode(it.ParentIndexNumber || '?', it.IndexNumber || '?') + ' · ' + it.Name
        : (it.ProductionYear ? String(it.ProductionYear) : '');
      var resume = it.UserData && it.UserData.PlaybackPositionTicks ? Math.floor(it.UserData.PlaybackPositionTicks / 10000) : 0;
      var base = {
        id: 'jf:' + it.Id,
        title: title, subtitle: subtitle,
        officialRating: it.OfficialRating || '',
        poster: jf.img(it, 'Primary', 300),
        ref: { source: 'jellyfin', id: it.Id },
        resumeMs: resume || null
      };
      base.prepare = function () { return jf.buildPlayable(it.Id, base, {}); };
      return base;
    },

    /* Monta o item tocável: decide direto x conversão e prepara faixas */
    buildPlayable: function (itemId, base, choice) {
      return jf.item(itemId).then(function (full) {
        // várias versões (ex.: 4K e 1080p): usa a de maior resolução, depois maior taxa
        var sources = (full.MediaSources || []).slice();
        var vw = function (m) { var v = (m.MediaStreams || []).filter(function (x) { return x.Type === 'Video'; })[0]; return v ? (v.Width || 0) : 0; };
        sources.sort(function (a, b) { return (vw(b) - vw(a)) || ((b.Bitrate || 0) - (a.Bitrate || 0)); });
        var ms = choice.mediaSourceId ? sources.filter(function (m) { return m.Id === choice.mediaSourceId; })[0] : sources[0];
        if (!ms) throw new Error(T("Este item não tem mídia reproduzível."));
        var streams = ms.MediaStreams || [];
        var audios = streams.filter(function (s) { return s.Type === 'Audio'; });
        var subs = streams.filter(function (s) { return s.Type === 'Subtitle'; });
        var prefA = P.settings.get('audioLang'), fbA = P.settings.get('audioFallback');

        // escolha do áudio
        var aIdx = choice.audio;
        if (aIdx === undefined) {
          var good = audios.filter(function (a) { return !UNSUPPORTED_AUDIO.test(a.Codec || ''); });
          var byLang = function (list, l) { return list.filter(function (a) { return P.langKey(a.Language) === l; })[0]; };
          var def = audios.filter(function (a) { return a.Index === ms.DefaultAudioStreamIndex; })[0];
          var pick = byLang(good, prefA) || byLang(audios, prefA) || (def && !UNSUPPORTED_AUDIO.test(def.Codec) ? def : null) || byLang(good, fbA) || good[0] || def || audios[0];
          aIdx = pick ? pick.Index : undefined;
        }
        var aStream = audios.filter(function (a) { return a.Index === aIdx; })[0];
        var needAudioConv = aStream && UNSUPPORTED_AUDIO.test(aStream.Codec || '');
        var burn = choice.burnSub;
        var mode = P.settings.get('jfDirect');
        // vídeo que a TV não decodifica: H.264 10-bit, Dolby Vision sem HDR10 (perfil 5), 8K
        var vs = streams.filter(function (x) { return x.Type === 'Video'; })[0];
        var badVideoWhy = vs ? P.tv.videoProblem(vs.Codec, vs.Width, vs.BitDepth, vs.VideoRangeType) : '';
        var badVideo = !!badVideoWhy;
        var transcode = burn !== undefined || mode === 'transcode' || (mode === 'auto' && (needAudioConv || badVideo));
        var playSessionId = P.uuid().replace(/-/g, '');
        var srv = session.server, tok = session.token;
        var url, method;

        if (!transcode) {
          var cont = String(ms.Container || '').split(',')[0];
          url = srv + '/Videos/' + itemId + '/stream' + (cont ? '.' + cont : '') + '?static=true&mediaSourceId=' + ms.Id +
            '&deviceId=' + encodeURIComponent(deviceId) + '&ApiKey=' + tok + '&PlaySessionId=' + playSessionId + (ms.ETag ? '&Tag=' + ms.ETag : '');
          method = 'DirectPlay';
        } else {
          var vcodec = burn !== undefined || badVideo ? 'h264' : 'hevc,h264';
          url = srv + '/Videos/' + itemId + '/master.m3u8?MediaSourceId=' + ms.Id + '&DeviceId=' + encodeURIComponent(deviceId) +
            '&ApiKey=' + tok + '&PlaySessionId=' + playSessionId + '&VideoCodec=' + vcodec + '&AudioCodec=eac3,ac3,aac' +
            '&AllowVideoStreamCopy=' + (burn === undefined && !badVideo) + '&AllowAudioStreamCopy=' + (!needAudioConv) +
            '&TranscodingMaxAudioChannels=6&MaxStreamingBitrate=140000000&SegmentContainer=ts&MinSegments=1&BreakOnNonKeyFrames=false' +
            '&RequireAvc=false&EnableAutoStreamCopy=true' +
            (aIdx !== undefined ? '&AudioStreamIndex=' + aIdx : '') +
            (badVideo && vs && vs.Width > P.tv.caps.maxWidth ? '&MaxWidth=' + P.tv.caps.maxWidth : '') +
            (burn !== undefined ? '&SubtitleStreamIndex=' + burn + '&SubtitleMethod=Encode' +
              // gravar legenda exige reconverter o vídeo: em 1080p o servidor dá conta e a imagem fica nítida
              ((vs && vs.Width > 1920) ? '&MaxWidth=1920&MaxHeight=1080' : '') + '&VideoBitrate=' + BURN_BITRATE : '') +
            (choice.startMs ? '&StartTimeTicks=' + Math.floor(choice.startMs * 10000) : '');
          method = 'Transcode';
        }

        var audioOrdinal = audios.indexOf(aStream);
        var item = Object.assign({}, base);
        item.officialRating = full.OfficialRating || base.officialRating || '';
        item.url = url;
        item.displayUrl = srv + ' · ' + (full.Path || full.Name);
        item.compat = badVideo && method === 'DirectPlay' ? { level: 'block', short: badVideoWhy, issues: [T("O vídeo é {0}, que a TV não decodifica. Mude \"Jellyfin: modo de reprodução\" para Automático para o servidor converter.", badVideoWhy)] } : null;
        item.techNote = method === 'Transcode' && badVideo && burn === undefined ? T("Servidor convertendo o vídeo ({0} não é suportado pela TV)", badVideoWhy) : method === 'DirectPlay' ? T("Reprodução direta (sem conversão)") :
          burn !== undefined ? T("Servidor convertendo vídeo para gravar a legenda") : T("Vídeo original, áudio convertido pelo servidor ({0} → E-AC3)", (aStream && aStream.Codec || '').toUpperCase());
        item.burnedSub = burn;
        // conversão (HLS): ir para outra posição recomeça a conversão nela
        if (transcode) item.restartAt = function (pos) { return jf.buildPlayable(itemId, base, { audio: aIdx, burnSub: burn, mediaSourceId: ms.Id, startMs: pos }); };
        item.errorHint = method === 'DirectPlay' ? T("Tente mudar \"Jellyfin: modo de reprodução\" para \"Converter\" nas configurações.") : T("Verifique se o servidor Jellyfin tem o ffmpeg configurado.");

        // áudio: lista própria (troca pode exigir reabrir com conversão)
        item.customAudio = audios.map(function (a) {
          return {
            lang: a.Language || '', codec: a.Codec || '', channels: a.Channels || 0, title: a.Title || '',
            selected: a.Index === aIdx,
            note: UNSUPPORTED_AUDIO.test(a.Codec || '') ? T("O servidor converte este áudio (a TV não decodifica {0})", String(a.Codec).toUpperCase()) : (a.IsDefault ? T("Padrão") : ''),
            select: function () {
              if (a.Index === aIdx) return;
              var canDirect = !transcode && !UNSUPPORTED_AUDIO.test(a.Codec || '');
              if (canDirect && P.player.selectAudioOrdinal(audios.indexOf(a))) {
                item.customAudio.forEach(function (x) { x.selected = false; }); this.selected = true; aIdx = a.Index;
                P.toast(T("Áudio: {0} {1}", P.langName(a.Language), String(a.Codec).toUpperCase()));
                return;
              }
              P.toast(T("Trocando áudio…"));
              jf.buildPlayable(itemId, base, { audio: a.Index, burnSub: burn, mediaSourceId: ms.Id }).then(function (n) { n.forceStart = undefined; P.player.reopen(n); });
            }
          };
        });

        // legendas: texto vai para o renderizador próprio; imagem (PGS) é gravada pelo servidor
        item.externalSubs = subs.map(function (s) {
          var codec = String(s.Codec || '').toLowerCase();
          var label = (s.DisplayTitle || s.Title || P.langName(s.Language)) + (s.IsExternal ? T(" (externa)") : '');
          if (IMAGE_SUBS.test(codec) || s.IsTextSubtitleStream === false) {
            return {
              key: s.Index, label: label, lang: s.Language || '', forced: !!s.IsForced, burn: true, hint: codec,
              action: function () {
                P.toast(T("Legenda de imagem: pedindo ao servidor para converter o vídeo…"), 4000);
                jf.buildPlayable(itemId, base, { audio: aIdx, burnSub: s.Index, mediaSourceId: ms.Id }).then(function (n) { P.player.reopen(n); });
              }
            };
          }
          var fmt = /^(ass|ssa)$/.test(codec) ? 'ass' : codec === 'vtt' || codec === 'webvtt' ? 'vtt' : 'srt';
          var subUrl = srv + '/Videos/' + itemId + '/' + ms.Id + '/Subtitles/' + s.Index + '/0/Stream.' + fmt + '?ApiKey=' + tok;
          var d = P.sources.url.subFromUrl(subUrl, label);
          d.lang = s.Language || ''; d.forced = !!s.IsForced; d.hint = fmt; d.key = s.Index;
          return d;
        });
        if (burn !== undefined) {
          // ao gravar, "desligar" volta para reprodução normal
          item.externalSubs.unshift({
            label: T("Remover legenda gravada"), burn: true, action: function () {
              jf.buildPlayable(itemId, base, { audio: aIdx, mediaSourceId: ms.Id }).then(function (n) { P.player.reopen(n); });
            }
          });
        }

        // capítulos (com imagem, se o servidor gerou)
        var chapters = (full.Chapters || []).map(function (c, i) {
          return {
            start: Math.floor((c.StartPositionTicks || 0) / 10000), title: c.Name || (T("Capítulo {0}{1}", i, 1)),
            image: c.ImageTag ? srv + '/Items/' + itemId + '/Images/Chapter/' + i + '?maxWidth=320&quality=80&tag=' + c.ImageTag : ''
          };
        });
        chapters.forEach(function (c, i) { c.end = chapters[i + 1] ? chapters[i + 1].start : Math.floor((full.RunTimeTicks || 0) / 10000); });
        item.loadChapters = function () { return Promise.resolve(chapters); };

        // abertura/créditos: API nativa (10.10+) e, se vazia, plugin Intro Skipper
        var SEG = ['unknown', 'commercial', 'preview', 'recap', 'outro', 'intro'];
        item.loadSegments = function () {
          return jf.api('GET', '/MediaSegments/' + itemId).then(function (r) {
            return (r && r.Items || []).map(function (x) {
              var t = typeof x.Type === 'number' ? SEG[x.Type] : String(x.Type || '').toLowerCase();
              return { type: t, start: Math.floor(x.StartTicks / 10000), end: Math.floor(x.EndTicks / 10000) };
            }).filter(function (x) { return x.end > x.start && x.type !== 'unknown'; });
          }).catch(function () { return []; }).then(function (list) {
            if (list.length || full.Type !== 'Episode') return list;
            return jf.api('GET', '/Episode/' + itemId + '/IntroTimestamps/v1').then(function (r) {
              return r && r.Valid ? [{ type: 'intro', start: Math.floor(r.IntroStart * 1000), end: Math.floor(r.IntroEnd * 1000) }] : [];
            }).catch(function () { return []; });
          });
        };

        // miniaturas da barra de busca (trickplay, Jellyfin 10.9+)
        var tp = full.Trickplay && (full.Trickplay[ms.Id] || full.Trickplay[Object.keys(full.Trickplay)[0]]);
        if (tp) {
          var widths = Object.keys(tp).map(Number).sort(function (a, b) { return Math.abs(a - 320) - Math.abs(b - 320); });
          var t = tp[widths[0]];
          if (t && t.Interval && t.TileWidth) {
            item.trickplay = {
              w: t.Width, h: t.Height, cols: t.TileWidth, rows: t.TileHeight, interval: t.Interval, count: t.ThumbnailCount,
              url: function (idx) { return srv + '/Videos/' + itemId + '/Trickplay/' + t.Width + '/' + idx + '.jpg?MediaSourceId=' + ms.Id + '&ApiKey=' + tok; }
            };
          }
        }

        // dados para buscar legenda online e leitura parcial (hash)
        var pids = full.ProviderIds || {};
        var isEp = full.Type === 'Episode';
        item.subSearch = {
          tmdb_id: !isEp ? pids.Tmdb : undefined,
          imdb_id: !isEp ? pids.Imdb : undefined,
          originalQuery: !isEp ? (full.OriginalTitle || '') : '',
          query: isEp ? full.SeriesName : full.Name,
          season_number: isEp ? full.ParentIndexNumber : undefined,
          episode_number: isEp ? full.IndexNumber : undefined,
          year: !isEp ? full.ProductionYear : undefined,
          resolve: isEp && full.SeriesId ? function () {
            return jf.item(full.SeriesId).then(function (ser) {
              var sp = (ser && ser.ProviderIds) || {};
              return Object.assign({}, item.subSearch, {
                parent_tmdb_id: sp.Tmdb,
                parent_imdb_id: sp.Imdb,
                originalQuery: (ser && ser.OriginalTitle) || '',
                query: (ser && ser.Name) || full.SeriesName
              });
            }).catch(function () { return item.subSearch; });
          } : null
        };
        item.fileSize = ms.Size || 0;
        item.fileName = (full.Path || '').split(/[\\/]/).pop();
        if (!transcode) item.reader = function (o, l) { return P.sources.url.readRange(url, o, l); };
        item.sourceWidth = vw(ms);
        if (sources.length > 1) {
          item.versions = sources.map(function (m) {
            return { id: m.Id, label: m.Name || (vw(m) + 'p'), width: vw(m), bitrate: m.Bitrate || 0, selected: m.Id === ms.Id,
              select: function () { jf.buildPlayable(itemId, base, { mediaSourceId: m.Id }).then(function (n) { P.player.reopen(n); }); } };
          });
        }

        // relatórios de progresso para o servidor (sincroniza "continuar assistindo" e assistido)
        var ticks = function (ms_) { return Math.floor(ms_ * 10000); };
        var payload = function (pos, paused) {
          return {
            ItemId: itemId, MediaSourceId: ms.Id, PlaySessionId: playSessionId, PositionTicks: ticks(pos || 0), IsPaused: !!paused,
            CanSeek: true, PlayMethod: method, AudioStreamIndex: aIdx, SubtitleStreamIndex: burn !== undefined ? burn : -1
          };
        };
        item.onStart = function () {
          jf.api('POST', '/Sessions/Playing', payload(base.resumeMs || 0, false)).catch(function () { });
          if (!transcode && audioOrdinal >= 0) setTimeout(function () { P.player.selectAudioOrdinal(audioOrdinal); }, 250);
        };
        item.onProgress = function (pos, paused) { jf.api('POST', '/Sessions/Playing/Progress', payload(pos, paused)).catch(function () { }); };
        item.onStop = function (pos) {
          jf.api('POST', '/Sessions/Playing/Stopped', payload(pos, true)).catch(function () { });
          if (transcode) jf.api('DELETE', '/Videos/ActiveEncodings?DeviceId=' + encodeURIComponent(deviceId) + '&PlaySessionId=' + playSessionId).catch(function () { });
        };
        return item;
      });
    },

    buildQueueFor: function (it) {
      if (it.Type === 'Episode' && it.SeriesId && it.SeasonId) {
        return jf.episodes(it.SeriesId, it.SeasonId).then(function (eps) {
          var idx = 0; eps.forEach(function (e, i) { if (e.Id === it.Id) idx = i; });
          return { queue: eps.map(jf.makeItem), index: idx };
        }).catch(function () { return { queue: [jf.makeItem(it)], index: 0 }; });
      }
      return Promise.resolve({ queue: [jf.makeItem(it)], index: 0 });
    },

    restore: function (ref) {
      if (!jf.loggedIn()) return Promise.reject(new Error(T("Entre no Jellyfin primeiro.")));
      return jf.item(ref.id).then(jf.buildQueueFor);
    }
  };
})();
