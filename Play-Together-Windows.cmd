@echo off
title BuildPark - play together
cd /d "%~dp0"
where cloudflared >nul 2>nul && goto ready
if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" goto ready
if exist "%ProgramFiles%\cloudflared\cloudflared.exe" goto ready
echo To let people join from other devices, BuildPark uses cloudflared, a free tool from Cloudflare.
echo Windows will now install it. Press Ctrl+C to cancel.
pause
winget install --id Cloudflare.cloudflared -e
:ready
call Start-Windows.cmd share
