@echo off
title Safon Ads - enter API keys (hidden input, local only)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0set-keys.ps1"
echo.
echo Done. You can close this window and reply "saved" in chat.
pause
