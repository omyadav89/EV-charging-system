@echo off
chcp 65001 >nul
title EV Charge — WEB server
cd /d "%~dp0backend"

if not exist ".env" (
  echo .env bana rahe hain .env.example se...
  copy /Y ".env.example" ".env" >nul
)

where node >nul 2>&1
if errorlevel 1 (
  echo [GALATI] Node.js install nahi mila. Pehle yeh install karo: https://nodejs.org  ^(LTS^)
  pause
  exit /b 1
)

echo npm install ^(pehli baar thoda time^)...
call npm install --no-audit --fund false
if errorlevel 1 (
  echo npm install FAIL
  pause
  exit /b 1
)

echo.
echo Thodi der me browser khulega. YE WINDOW BAND MAT KARNA.
if exist "%~dp0open-browser-5001.cmd" start /b "" "%~dp0open-browser-5001.cmd"

call npm start
echo.
echo Server band ho gaya. Dubara chalane ke liye isi file par double-click.
pause
