@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem Windows launcher: double-click it, or run "tv-install.cmd <TV-IP>" in a terminal.
rem It runs tv-install.ps1 without changing the PowerShell execution policy.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tv-install.ps1" %*
echo.
pause
