#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Packages, signs and installs Prisma Player on a Samsung TV, using a container with the Tizen CLI
# (no Tizen Studio needed). Linux (podman or docker) and macOS (Docker Desktop, OrbStack, Colima or podman).
# On Windows, use tv-install.cmd / tv-install.ps1 instead.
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
DIR="$(cd "$(dirname "$0")" && pwd)"

if [ "$(uname -s)" = "Darwin" ]; then
  # macOS: Docker Desktop is the usual engine. Host networking does not reach the LAN there,
  # but the default network does, and the TV sees the Mac's own IP.
  ENGINE="$(command -v docker || command -v podman || true)"
  NET=""
else
  ENGINE="$(command -v podman || command -v docker || true)"
  NET="--network host"
fi
if [ -z "$ENGINE" ]; then
  echo "A container engine is required:"
  echo "  Linux: install podman or docker from your distribution."
  echo "  macOS: install Docker Desktop (https://www.docker.com/products/docker-desktop/) and open it once."
  exit 1
fi
if ! "$ENGINE" info >/dev/null 2>&1; then
  echo "$(basename "$ENGINE") is installed but not running. Start it (on macOS: open Docker Desktop) and try again."
  exit 1
fi
# SELinux label for podman on Linux; docker and macOS do not need it.
VOL=":Z"
{ [ "$(basename "$ENGINE")" = "docker" ] || [ "$(uname -s)" = "Darwin" ]; } && VOL=""

# The Tizen image is built for x86-64. On Apple Silicon and ARM Linux it runs emulated (slower, but works).
"$ENGINE" run --rm $NET --platform linux/amd64 \
  -e TV_IP="$TV_IP" -e PROFILE="$PROFILE" \
  -v "$DIR":/app$VOL \
  -v tizendata:/home/developer \
  docker.io/vitalets/tizen-webos-sdk bash /app/tools/container-install.sh
