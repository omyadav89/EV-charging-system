@echo off
setlocal
cd /d "%~dp0backend"
if not exist ".env" (
  echo Creating .env from .env.example ...
  copy /Y ".env.example" ".env"
)
echo Installing dependencies if needed...
call npm install --no-audit --fund false
echo.
echo FIRST TIME ONLY: run manually once: npm run seed
echo Site + API: http://127.0.0.1:5001/
echo ^(Purana URL 5500 optional hai — ab seedha 5001 kholo.^)
echo Is window ko BAND MAT KARNA ^(band = site band^).
call npm start
pause
