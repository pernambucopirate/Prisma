#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Runs INSIDE the vitalets/tizen-webos-sdk container. Do not run it directly:
# tv-install.sh (Linux/macOS), tv-install.ps1 (Windows) and the GitHub release workflow call it.
#
# The project folder is mounted at /app. Environment:
#   TV_IP    TV address. Empty = only build the package.
#   PROFILE  certificate profile (default "prisma"). Created on the first run if missing.
#   OUT      optional folder that receives a copy of the package as Prisma-<version>.wgt
set -e
PROFILE="${PROFILE:-prisma}"
APP_ID="PrSmPlay01.Prisma"
PKG_ID="PrSmPlay01"

if ! tizen security-profiles list 2>/dev/null | grep -qw "$PROFILE"; then
  echo "==> Creating a Tizen author certificate (profile $PROFILE)"
  tizen certificate -a "$PROFILE" -p prismaplayer -c BR -f "$PROFILE" >/dev/null
  P12=$(find "$HOME" -name "$PROFILE.p12" | head -1)
  [ -n "$P12" ] || { echo "Certificate file was not created."; exit 1; }
  tizen security-profiles add -n "$PROFILE" -a "$P12" -p prismaplayer >/dev/null
  # Without a desktop keyring (containers, CI) the Tizen CLI cannot read the passwords it saved in
  # *.pwd files and packaging fails with "An error has occurred". Store them in profiles.xml instead.
  PXML=$(find "$HOME" -name profiles.xml -path '*tizen-studio-data*' | head -1)
  if [ -n "$PXML" ]; then
    sed -i -e 's|password="[^"]*/author/[^"]*\.pwd"|password="prismaplayer"|g' \
           -e 's|password="[^"]*distributor[^"]*\.pwd"|password="tizenpkcs12passfordsigner"|g' "$PXML"
    tizen cli-config "profiles.path=$PXML" >/dev/null || true
  fi
fi

rm -rf /tmp/app /tmp/out && mkdir -p /tmp/app /tmp/out
cp -r /app/config.xml /app/index.html /app/icon.png /app/css /app/js /app/img /tmp/app/
rm -rf /tmp/app/js/node_modules
if [ -f /app/chaves.json ]; then cp /app/chaves.json /tmp/app/; else echo '{}' > /tmp/app/chaves.json; fi

echo '==> Packaging and signing'
if ! tizen package -t wgt -s "$PROFILE" -o /tmp/out -- /tmp/app || ! ls /tmp/out/*.wgt >/dev/null 2>&1; then
  echo '--> Packaging failed. Tizen CLI log:'
  tail -n 40 "$(find / -name cli.log -path "*tools/ide*" 2>/dev/null | head -1)" 2>/dev/null || true
  exit 1
fi
mv /tmp/out/*.wgt /tmp/out/prisma.wgt

if [ -n "$OUT" ]; then
  VER=$(grep -o 'version="[0-9][^"]*"' /app/config.xml | sed -n '2{s/version="//;s/"//;p}')
  cp /tmp/out/prisma.wgt "$OUT/Prisma-${VER:-dev}.wgt"
  echo "    Package: $OUT/Prisma-${VER:-dev}.wgt"
fi
[ -n "$TV_IP" ] || exit 0

echo "==> Connecting to the TV $TV_IP"
sdb connect "$TV_IP"
echo '==> Installing'
if ! tizen install -n prisma.wgt -s "$TV_IP:26101" -- /tmp/out | tee /tmp/log | grep -q 'successfully'; then
  cat /tmp/log
  echo '--> trying the TV installer directly'
  sdb -s "$TV_IP:26101" shell 0 vd_appinstall "$PKG_ID" /home/owner/share/tmp/sdk_tools/tmp/prisma.wgt
fi
tizen run -p "$APP_ID" -s "$TV_IP:26101" || true
echo 'Done! Prisma Player is also in the TV app list.'
