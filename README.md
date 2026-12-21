<p align="center"><img src="icon.png" width="128" alt="Prisma Player"></p>

<h1 align="center">Prisma Player</h1>

<p align="center">
A free, open-source video player for <b>Samsung Smart TVs</b> (Tizen).<br>
USB drives, network folders, links and Jellyfin, with hardware 4K/8K HDR playback and subtitles you can style the way you like.
</p>

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue" alt="License: GPL-3.0-or-later"></a>
<img src="https://img.shields.io/badge/Tizen-2.3%20→%209%2B-1428A0" alt="Tizen 2.3 to 9+">
<img src="https://img.shields.io/badge/languages-10-8b5cf6" alt="10 languages">
<a href="https://ko-fi.com/pernambucopirate"><img src="https://img.shields.io/badge/Ko--fi-support-ff5e5b?logo=ko-fi&logoColor=white" alt="Ko-fi"></a>
</p>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a></p>

![Home screen](docs/screenshots/home.jpg)

## Why

I made Prisma for my own TV and, after using it, decided to share it. It plays files straight through the TV's hardware decoder (**AVPlay**), so you get native 4K/8K, HDR10, HDR10+ and HLG, with no re-encoding. Everything the TV cannot do by itself, like most subtitle formats, styling, sync, embedded MP4 subtitles and DTS audio, the app handles itself.

There are no ads, no accounts and no tracking.

## Features

**Sources**
- **USB** drives and external disks, with one card per connected device. It finds subtitles next to the video and in `Subs/` or `Legendas/` folders, shows a storage meter and can delete watched videos.
- **Network folders**: HTTP indexes from nginx, Apache, Caddy, miniserve, `python -m http.server`…
- **Links**: HTTP files, HLS, DASH and M3U playlists.
- **Jellyfin / Emby** with a streaming-style interface:
  - Home, Movies, Shows, My list and Search tabs.
  - Detail pages with cast photos, seasons, similar titles and technical info.
  - Rating badges, trickplay thumbnails, intro and credits skipping, and progress sync.

**Subtitles** (rendered by the app)
- Formats: SRT, VTT, ASS/SSA, SAMI and MicroDVD, plus embedded text tracks.
- **MP4 embedded subtitles** (tx3g, TTML, fragmented WEB-DL) are extracted in the background, including from files larger than 2 GB. A `.srt` copy is saved next to the video.
- Styling with a live preview: font, size, colors, outline, shadow, background, position and line spacing.
- The encoding is detected automatically (UTF-8, UTF-16 or Windows-1252).
- **Quick sync** with one button. Two sync points also fix the subtitle speed (25 vs 23.976 fps). Adjustments are saved per video.
- **OpenSubtitles**: searches by file hash and can download automatically when the subtitle in your language is missing.
- Image subtitles (PGS/VobSub) on Jellyfin: the app first looks for a text version, so the server does not have to re-encode the video.

**Playback**
- Resumes where you stopped, and goes back a few seconds depending on how long ago that was.
- Plays the next episode with a countdown, and follows the folder queue.
- Chapters, sleep timer, aspect ratio, seek by percentage (keys 0–9) and a technical info panel.
- Chooses audio and subtitles by language. Tracks the TV cannot decode are skipped (DTS on 2018+ models, TrueHD).
- Warns about codecs the TV can't play (H.264 10-bit, Dolby Vision profile 5, AV1/VP9 on older models…) before you press play.
- Remote control, keyboard, and Xbox / DualSense controllers.

**Interface**
- **10 languages**: Português, English, Español, 中文（简体）, हिन्दी, Français, العربية, বাংলা, Русский, اردو. It follows the TV language by default, and Arabic and Urdu are shown right-to-left.
- A guide to the TV's own picture settings, and an Audio & Bluetooth page.
- A lite mode for slow TVs.

| | | |
|---|---|---|
| ![Jellyfin](docs/screenshots/jellyfin.jpg) | ![Details](docs/screenshots/details.jpg) | ![Subtitles](docs/screenshots/subtitles.jpg) |
| ![Settings](docs/screenshots/settings.jpg) | ![Languages](docs/screenshots/languages.jpg) | ![Arabic, right-to-left](docs/screenshots/arabic-rtl.jpg) |

## Compatibility

Prisma checks what your TV can do instead of assuming one model.

| TV year | Tizen | Notes |
|---|---|---|
| 2015–2016 | 2.3 / 2.4 | Polyfills and a CSS fallback are loaded automatically. DTS is supported by these TVs. |
| 2017–2018 | 3.0 / 4.0 | CSS fallback when needed. HDR10+ from 2018. |
| 2019–2025+ | 5.0 → 9+ | Full support. AV1 from 2020 models. |

- **Screens**: Full HD, 4K and 8K panels. The interface is laid out for 1920×1080 and scales itself if the TV gives apps a 1280×720 page.
- **Codecs**: the app reads the TV's capabilities (panel, HDR, model year) and only warns about what that TV really cannot play.
- It was developed and tested on a 2020 4K QLED (Tizen 5.5). Reports from other models are very welcome. Please open an issue.

## Install

You need a computer on the same network as the TV.

### 1. Turn on Developer Mode on the TV
1. Find your computer's IP address (`hostname -I` on Linux).
2. On the TV, open **Apps**. With the Apps screen focused, type **1 2 3 4 5** on the remote. On remotes without numbers, use the on-screen **123** button.
3. Turn **Developer mode** on, type the computer's IP and confirm.
4. Restart the TV by **holding the power button** until it turns back on.
5. Write down the TV's IP: *Settings › General › Network › Network Status*.

### 2. Install with a container (easiest, any Linux)
You need `podman` or `docker`. Download this repository and run:
```bash
./tv-install.sh <TV-IP>
```
The script uses the [`vitalets/tizen-webos-sdk`](https://hub.docker.com/r/vitalets/tizen-webos-sdk) image. It creates a signing certificate on the first run, then packages, installs and opens the app. Run the same command to update.

### 3. Or with Tizen Studio
Install [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download) with the **Samsung Certificate Extension** and **TV Extensions**. Then:
```bash
~/tizen-studio/tools/sdb connect <TV-IP>
./build.sh <TV-IP>
```

### Samsung certificate
Some TV models refuse apps signed with a plain Tizen certificate. If the installation fails with a certificate error:
1. With the TV connected, open the Tizen Studio **Certificate Manager** and create a **Samsung › TV** profile named `prisma`. It reads the TV's DUID and asks you to sign in with a Samsung account.
2. In the **Device Manager**, right-click the TV and choose **Permit to install applications**.
3. Run `./build.sh <TV-IP>` again.

### Optional: free API keys
Posters and synopses come from [TMDB](https://www.themoviedb.org/settings/api), and online subtitles from [OpenSubtitles](https://www.opensubtitles.com/consumers). Both keys are free.

You can type them in *Settings › Accounts and keys*. To avoid typing with the remote, copy `chaves.exemplo.json` to `chaves.json` before installing:
```json
{ "tmdb": "YOUR_KEY", "opensubtitles_api_key": "YOUR_KEY", "opensubtitles_usuario": "", "opensubtitles_senha": "" }
```
`chaves.json` is ignored by git, so it is never published.

## Remote control

| Key | Action |
|---|---|
| OK | Pause/resume. When the "Skip" button shows, skips the segment |
| ◀ ▶ | Seek (hold to speed up) |
| ▲ ▼ | Show the controls |
| CH ▲ / CH ▼ | Next / previous chapter |
| 🔴 Red | Subtitles |
| 🟢 Green | Audio |
| 🟡 Yellow | Quick subtitle sync (in lists: remove item) |
| 🔵 Blue / Info | Technical info |
| 0–9 | Jump to 0%–90% |
| Back | Close panel, hide controls or stop |

Press **?** on a keyboard, or **View/Create** on a controller, to see all shortcuts.

## Privacy

Prisma does not collect, send or sell any data. There is no analytics and no crash reporting.

The app only connects to the servers you use:
- your Jellyfin server, network folders and links;
- TMDB and OpenSubtitles, only if you add keys.

Settings, history and keys stay on the TV.

## Develop

Open `index.html` in Chrome or Chromium at 1920×1080. Outside a TV, the app uses the browser's `<video>` element and a demo USB drive.
- Arrows, Enter and Esc navigate.
- F1–F4 act as the color keys.

```
config.xml           Tizen manifest
index.html           layers: video, interface, player, dialogs
css/app.css          styles (1920×1080)
css/legacy.css       generated: fallback for engines without CSS variables/grid
css/rtl.css          generated: mirrored layout for Arabic and Urdu
js/polyfills.js      fills the gaps of Tizen 2.3–4.0 web engines
js/i18n.js           T() and language loading; js/lang/*.js hold the translations
js/platform.js       TV capabilities (year, panel, HDR, codecs) and screen scaling
js/engine.js         AVPlay + HTML5 engines
js/player.js         player, tracks, subtitles, resume, next episode
js/subtitles.js      subtitle parsers, renderer and styles
js/mp4.js, mkv.js    container parsers (chapters, tracks, embedded subtitles)
js/sources/*.js      USB, URL/M3U/HTTP folder, Jellyfin
js/views*.js         screens
tools/               translation checker, CSS generators, QR code generator
```

The code is plain ES5 with no build step and no dependencies, so it runs on 2015 TVs. Before sending a change, run:
```bash
cd tools && npm install acorn acorn-walk && cd ..
node tools/i18n-keys.js              # every text translated, placeholders intact
python3 tools/make-legacy-css.py     # after editing css/app.css
python3 tools/make-rtl-css.py        # after editing css/app.css
```
See [CONTRIBUTING.md](CONTRIBUTING.md) for translations and code guidelines.

## Support the project

Prisma is free and will stay free. If it is useful to you, you can support it:
- ☕ **Ko-fi**: <https://ko-fi.com/pernambucopirate>
- 🇧🇷 **Pix** (random key): `7794a7c2-b1c8-4f7a-af95-3ae05116a46c`

Both are also in the app, with QR codes, at the end of *Settings › Donation*.

## License

Copyright © 2026 PernambucoPirate.

Prisma Player is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License** as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY. See [LICENSE](LICENSE).

Samsung, Tizen, Jellyfin, TMDB, OpenSubtitles, Dolby, DTS, Xbox and PlayStation are trademarks of their respective owners. Prisma Player is not affiliated with them.
