# Changelog

## Unreleased (repository only, the app is unchanged)
- Install on **Windows** (`tv-install.cmd` / `tv-install.ps1`, with Docker Desktop or Tizen Studio) and **macOS** (`tv-install.sh` with Docker Desktop, or `build.sh` with Tizen Studio).
- `build.sh` creates a certificate profile when there is none.
- GitHub Actions checks the code and translations, and attaches a `Prisma-<version>.wgt` to each release.
- README: install steps for the three systems, ready-made `.wgt` and troubleshooting.
## 2.0.0 — first public release
- Published under the **GNU GPL v3 or later**.
- **10 interface languages**: Português, English, Español, 中文（简体）, हिन्दी, Français, العربية, বাংলা, Русский, اردو. They follow the TV language by default and can be chosen in *Settings › App language*. Arabic and Urdu use a right-to-left layout. Dates, clock (12/24 h), decimal separator and episode codes (S1E2 / T1E2) follow the language. TMDB metadata comes in the chosen language.
- **More TVs**:
  - Polyfills for Tizen 2.3–4.0 web engines.
  - CSS fallback for engines without CSS variables or grid.
  - Subtitle styling without CSS variables.
  - The interface scales itself on TVs that give apps a 1280×720 page.
- **Detects what the TV supports** (model year, Full HD/4K/8K panel, HDR, HDR10+, AV1, VP9, DTS) instead of assuming one model. Codec warnings, Jellyfin conversion and the home screen badges follow it.
- **Donation** section at the end of Settings, with Ko-fi, Pix and the GitHub repository (with QR codes), plus a short message.
- Optional **name in the home greeting** (*Settings › General*).
- `tv-install.sh` works with podman or docker, asks for the TV IP and creates a signing certificate on the first run.
- New repository files: README (English and Portuguese), CONTRIBUTING, LICENSE, screenshots and tools to check translations and regenerate the fallback CSS and QR codes.

## 1.7.1
- Jellyfin seeking no longer gets stuck. If the TV does not answer a seek, the app tries a jump and, as a last resort, reopens the video at that position. Transcoded streams restart at that point.
- Image subtitles (DVDSUB/PGS) on Jellyfin: the app first looks for a text version on OpenSubtitles, so the video is not re-encoded. When the subtitle must be burned in, the server converts at 1080p / 16 Mbps.

## 1.6 – 1.7
- Embedded MP4 subtitles (tx3g, TTML, fragmented WEB-DL) are extracted in the background, with a progress bar on the cards. A `.srt` copy is saved next to the video. This works with files larger than 2 GB.
- Grid layout on the home screen and in USB folders.
- Fixed "Invalid path" when the TV renames USB devices, and duplicate "Continue watching" items.

## 1.5
- Streaming-style Jellyfin interface:
  - Home, Movies, Shows, My list and Search tabs, with a large backdrop and category rows.
  - Detail pages with cast photos, seasons, similar titles and technical info.
- Brazilian and US rating badges, also on USB movies (via TMDB).
- One card per connected USB device.

## 1.4
- Keyboard shortcuts, and Xbox / DualSense controllers.
- USB storage meter.
- Audio & Bluetooth page.
- Fixed Jellyfin login on Jellyfin 10.11+.

## 1.3
- Delete videos from the USB drive.
- Smart resume.
- Codec warnings before playing.

## 1.2
- Faster USB.
- Quick subtitle sync, with speed correction and per-video adjustments.
- Automatic OpenSubtitles download.

## 1.1
- Skip intro and credits.
- Chapters, trickplay thumbnails, online subtitles and TMDB posters.
- Sleep timer, lite mode and the picture settings guide.
