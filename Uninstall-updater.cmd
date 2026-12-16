@echo off
echo Stops automatic updates of Frost (the look stays installed).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1" -UpdaterOnly
pause
