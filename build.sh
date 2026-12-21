#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Packages, signs and installs Prisma Player with a local Tizen Studio (Linux or macOS).
# Alternative to tv-install.sh for people who already use Tizen Studio. On Windows: tv-install.ps1 -TizenStudio
# Usage:  ./build.sh <TV-IP>      (without an IP it only builds dist/*.wgt)
# Optional: PROFILE (certificate profile, default "prisma"), TIZEN_HOME (default ~/tizen-studio)
set -euo pipefail

TIZEN_HOME="${TIZEN_HOME:-$HOME/tizen-studio}"
TIZEN="$TIZEN_HOME/tools/ide/bin/tizen"
SDB="$TIZEN_HOME/tools/sdb"
PROFILE="${PROFILE:-prisma}"
TV_IP="${1:-${TV_IP:-}}"
APP_ID="PrSmPlay01.Prisma"

cd "$(dirname "$0")"
if [ ! -x "$TIZEN" ]; then
  echo "Tizen CLI not found at $TIZEN"
  echo "Install Tizen Studio, or set TIZEN_HOME to its folder. Without Tizen Studio, use ./tv-install.sh."
  exit 1
fi

if ! "$TIZEN" security-profiles list 2>/dev/null | grep -qw "$PROFILE"; then
  echo "==> No certificate profile '$PROFILE'. Creating a Tizen author certificate"
  "$TIZEN" certificate -a "$PROFILE" -p prismaplayer -c BR -f "$PROFILE" >/dev/null
  P12="$(find "$TIZEN_HOME-data" "$HOME/tizen-studio-data" -name "$PROFILE.p12" 2>/dev/null | head -1)"
  [ -n "$P12" ] || { echo "Certificate not found. Create it in Tizen Studio › Tools › Certificate Manager."; exit 1; }
  "$TIZEN" security-profiles add -n "$PROFILE" -a "$P12" -p prismaplayer >/dev/null
fi

echo "==> Preparing a clean folder"
rm -rf dist && mkdir -p dist/app
cp -r config.xml index.html icon.png css js img dist/app/
rm -rf dist/app/js/node_modules
if [ -f chaves.json ]; then cp chaves.json dist/app/; else echo '{}' > dist/app/chaves.json; fi

echo "==> Signing with profile '$PROFILE'"
"$TIZEN" package -t wgt -s "$PROFILE" -o dist -- dist/app
WGT="$(ls dist/*.wgt | head -1)"
echo "    Package: $WGT"

if [ -z "$TV_IP" ]; then
  echo "Package ready. To install: ./build.sh <TV-IP>"
  exit 0
fi

echo "==> Connecting to the TV $TV_IP"
"$SDB" connect "$TV_IP"
SERIAL="$TV_IP:26101"

echo "==> Installing"
if ! "$TIZEN" install -n "$(basename "$WGT")" -s "$SERIAL" -- dist | tee dist/install.log | grep -q 'successfully'; then
  echo "Installation failed. If the log mentions a certificate, see \"Samsung certificate\" in README.md."
  exit 1
fi

echo "==> Opening the app"
"$TIZEN" run -p "$APP_ID" -s "$SERIAL" || true
echo "Done! Prisma Player is also in the TV app list."
