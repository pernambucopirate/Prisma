#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Packages, signs and installs Prisma Player with a local Tizen Studio (alternative to tv-install.sh).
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
[ -x "$TIZEN" ] || { echo "Tizen CLI not found at $TIZEN"; exit 1; }

echo "==> Preparing a clean folder"
rm -rf dist && mkdir -p dist/app
cp -r config.xml index.html icon.png css js img dist/app/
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
"$TIZEN" install -n "$(basename "$WGT")" -s "$SERIAL" -- dist

echo "==> Opening the app"
"$TIZEN" run -p "$APP_ID" -s "$SERIAL" || true
echo "Done! Prisma Player is also in the TV app list."
