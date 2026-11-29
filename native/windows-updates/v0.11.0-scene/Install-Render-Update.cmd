@echo off
setlocal
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0Install-Render-Update.ps1" %*
set "SCENE_UPDATE_EXIT=%ERRORLEVEL%"
pause
exit /b %SCENE_UPDATE_EXIT%
