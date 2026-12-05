@echo off
rem Double-clique ce fichier pour construire l'installateur de Pulse pour Windows.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1" %*
echo.
pause
