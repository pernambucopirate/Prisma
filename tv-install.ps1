# SPDX-License-Identifier: GPL-3.0-or-later
<#
.SYNOPSIS
  Packages, signs and installs Prisma Player on a Samsung TV from Windows.

.DESCRIPTION
  Uses Docker Desktop (or podman) with the same Tizen container as tv-install.sh, so Tizen Studio
  is not needed. If no container engine is found, or with -TizenStudio, it uses a local Tizen Studio.
  The TV must be in Developer Mode with this computer's IP (see README.md).

.EXAMPLE
  .\tv-install.cmd 192.168.0.31
  Easiest way: the .cmd file runs this script without changing the PowerShell execution policy.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\tv-install.ps1 192.168.0.31 -TizenStudio
#>
param(
  [Parameter(Position = 0)][string]$TvIp,
  [string]$CertProfile = 'prisma',
  [switch]$TizenStudio,
  [switch]$Docker
)
$ErrorActionPreference = 'Continue'
$Dir = $PSScriptRoot
$AppId = 'PrSmPlay01.Prisma'
$Image = 'docker.io/vitalets/tizen-webos-sdk'

if (-not $TvIp) { $TvIp = Read-Host 'TV IP address (e.g. 192.168.0.31)' }
$TvIp = $TvIp.Trim()
if ($TvIp -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { Write-Host "Invalid IP address: $TvIp" -ForegroundColor Red; exit 1 }

function Find-TizenStudio {
  $candidates = @($env:TIZEN_HOME, 'C:\tizen-studio', (Join-Path $env:USERPROFILE 'tizen-studio')) | Where-Object { $_ }
  foreach ($d in $candidates) { if (Test-Path (Join-Path $d 'tools\ide\bin\tizen.bat')) { return $d } }
  return $null
}
function Find-Engine {
  foreach ($e in 'docker', 'podman') {
    if (Get-Command $e -ErrorAction SilentlyContinue) {
      & $e info *> $null
      if ($LASTEXITCODE -eq 0) { return $e }
      Write-Host "$e is installed but not running. Start it (Docker Desktop) to use it." -ForegroundColor Yellow
    }
  }
  return $null
}

$ts = Find-TizenStudio
$engine = $null
if (-not $TizenStudio) { $engine = Find-Engine }

if ($engine -and -not $TizenStudio) {
  # ---- Container (same steps as tv-install.sh) ----
  Write-Host "==> Using $engine with the Tizen container"
  # sed strips Windows line endings, in case git converted the script to CRLF.
  & $engine run --rm --platform linux/amd64 `
    -e "TV_IP=$TvIp" -e "PROFILE=$CertProfile" `
    -v "${Dir}:/app" -v 'tizendata:/home/developer' `
    $Image bash -c 'sed s/\\r$// /app/tools/container-install.sh > /tmp/ci.sh && bash /tmp/ci.sh'
  exit $LASTEXITCODE
}

if (-not $ts) {
  Write-Host 'Nothing to build with. Install one of these and run this script again:' -ForegroundColor Red
  Write-Host '  - Docker Desktop: https://www.docker.com/products/docker-desktop/ (easiest)'
  Write-Host '  - Tizen Studio:   https://developer.tizen.org/development/tizen-studio/download'
  Write-Host 'If Tizen Studio is in another folder, set TIZEN_HOME to it.'
  exit 1
}

# ---- Local Tizen Studio ----
$tizen = Join-Path $ts 'tools\ide\bin\tizen.bat'
$sdb = Join-Path $ts 'tools\sdb.exe'
Write-Host "==> Using Tizen Studio at $ts"

$profiles = (& $tizen security-profiles list 2>&1) | Out-String
if ($profiles -notmatch ('\b' + [regex]::Escape($CertProfile) + '\b')) {
  Write-Host "==> No certificate profile '$CertProfile'. Creating a Tizen author certificate"
  & $tizen certificate -a $CertProfile -p prismaplayer -c BR -f $CertProfile | Out-Null
  $dataDirs = @("$ts-data", 'C:\tizen-studio-data', (Join-Path $env:USERPROFILE 'tizen-studio-data'))
  $p12 = Get-ChildItem -Path $dataDirs -Recurse -Filter "$CertProfile.p12" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $p12) { Write-Host 'Certificate not found. Create it in Tizen Studio > Tools > Certificate Manager.' -ForegroundColor Red; exit 1 }
  & $tizen security-profiles add -n $CertProfile -a $p12.FullName -p prismaplayer | Out-Null
}

Write-Host '==> Preparing a clean folder'
$dist = Join-Path $Dir 'dist'
$app = Join-Path $dist 'app'
if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
New-Item -ItemType Directory -Path $app -Force | Out-Null
foreach ($f in 'config.xml', 'index.html', 'icon.png', 'css', 'js', 'img') { Copy-Item (Join-Path $Dir $f) $app -Recurse }
$nm = Join-Path $app 'js\node_modules'
if (Test-Path $nm) { Remove-Item $nm -Recurse -Force }
$keys = Join-Path $Dir 'chaves.json'
if (Test-Path $keys) { Copy-Item $keys $app } else { Set-Content -Path (Join-Path $app 'chaves.json') -Value '{}' -Encoding Ascii }

Write-Host "==> Signing with profile '$CertProfile'"
& $tizen package -t wgt -s $CertProfile -o $dist '--' $app
$wgt = Get-ChildItem $dist -Filter '*.wgt' | Select-Object -First 1
if (-not $wgt) { Write-Host 'Packaging failed.' -ForegroundColor Red; exit 1 }
Write-Host "    Package: $($wgt.FullName)"

Write-Host "==> Connecting to the TV $TvIp"
& $sdb connect $TvIp
$serial = "${TvIp}:26101"

Write-Host '==> Installing'
$log = (& $tizen install -n $wgt.Name -s $serial '--' $dist 2>&1) | Out-String
Write-Host $log
if ($log -notmatch 'successfully') {
  Write-Host 'Installation failed. If the log mentions a certificate, see "Samsung certificate" in README.md.' -ForegroundColor Red
  exit 1
}

& $tizen run -p $AppId -s $serial | Out-Null
Write-Host 'Done! Prisma Player is also in the TV app list.' -ForegroundColor Green
