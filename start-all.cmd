@echo off
setlocal
cd /d "%~dp0."
title EV Charge
echo.
echo === EV Charge ===
echo WEB_CHALAO.cmd khul raha hai — browser 2 sec me khulega.
echo Black window BAND MAT karna.
echo.
start "EV Charge — WEB" "%~dp0WEB_CHALAO.cmd"
pause
