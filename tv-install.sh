#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Packages, signs and installs Prisma Player on a Samsung TV, using a container with the Tizen CLI
# (no Tizen Studio needed). Works with podman or docker on any Linux distro (Bazzite, Fedora, Ubuntu…).
#
# Usage:  ./tv-install.sh <TV-IP>
#         PROFILE=myprofile ./tv-install.sh <TV-IP>     (use another certificate profile)
#
# The TV must be in Developer Mode with this computer's IP (see README.md).
# On the first run, if there is no certificate profile, a Tizen author certificate is created and kept
# in the "tizendata" volume. Some TV models only accept apps signed with a Samsung certificate:
# if the installation is refused, follow "Samsung certificate" in README.md.
set -euo pipefail

TV_IP="${1:-${TV_IP:-}}"
if [ -z "$TV_IP" ]; then
  echo "Usage: $0 <TV-IP>    (e.g. $0 192.168.0.31)"
  exit 1
fi
PROFILE="${PROFILE:-prisma}"
APP_ID="PrSmPlay01.Prisma"
PKG_ID="PrSmPlay01"
DIR="$(cd "$(dirname "$0")" && pwd)"
ENGINE="$(command -v podman || command -v docker || true)"
[ -n "$ENGINE" ] || { echo "podman or docker is required."; exit 1; }
VOL=":Z"; [ "$(basename "$ENGINE")" = "docker" ] && VOL=""

"$ENGINE" run --rm --network host \
  -v "$DIR":/app$VOL \
  -v tizendata:/home/developer \
  docker.io/vitalets/tizen-webos-sdk bash -c "
set -e
if ! tizen security-profiles list 2>/dev/null | grep -qw '$PROFILE'; then
  echo '==> Creating a Tizen author certificate (profile $PROFILE)'
  tizen certificate -a '$PROFILE' -p prismaplayer -c BR -f '$PROFILE' >/dev/null
  P12=\$(find /home/developer -name '$PROFILE.p12' | head -1)
  tizen security-profiles add -n '$PROFILE' -a \"\$P12\" -p prismaplayer >/dev/null
fi
echo '==> Connecting to the TV $TV_IP'
sdb connect $TV_IP
rm -rf /tmp/app /tmp/out && mkdir -p /tmp/app /tmp/out
cp -r /app/config.xml /app/index.html /app/icon.png /app/css /app/js /app/img /tmp/app/
rm -rf /tmp/app/js/node_modules
if [ -f /app/chaves.json ]; then cp /app/chaves.json /tmp/app/; else echo '{}' > /tmp/app/chaves.json; fi
echo '==> Packaging and signing'
tizen package -t wgt -s '$PROFILE' -o /tmp/out -- /tmp/app
mv /tmp/out/*.wgt /tmp/out/prisma.wgt
echo '==> Installing'
if ! tizen install -n prisma.wgt -s $TV_IP:26101 -- /tmp/out | tee /tmp/log | grep -q 'successfully'; then
  cat /tmp/log
  echo '--> trying the TV installer directly'
  sdb -s $TV_IP:26101 shell 0 vd_appinstall $PKG_ID /home/owner/share/tmp/sdk_tools/tmp/prisma.wgt
fi
tizen run -p $APP_ID -s $TV_IP:26101 || true
echo 'Done! Prisma Player is also in the TV app list.'
"
