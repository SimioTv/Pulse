@echo off
rem Double-clique ce fichier pour construire l'APK de test.
rem Pour l'APK signe : build-apk.cmd -Release
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-apk.ps1" %*
echo.
pause
