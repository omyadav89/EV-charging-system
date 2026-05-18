@echo off
setlocal
cd /d "%~dp0."
echo.
echo === EV Charge frontend ===
echo Folder: %CD%
echo URL:    http://127.0.0.1:5500/index.html
echo.
echo Band mat karo jab tak "HTTP" / server running dikhe.
echo Pehli baar Node packages download ho sakte hain ^(~30 sec^).
echo.

where node >nul 2>&1
if %errorlevel% equ 0 (
  echo [OK] Node mil gaya — http-server chala rahe hain ^(port 5500^)...
  call npx --yes http-server@14.1.1 . -p 5500 -a 127.0.0.1 -c-1 --cors
  goto :end
)

where python >nul 2>&1
if %errorlevel% equ 0 (
  echo [OK] Python — built-in server...
  python -m http.server 5500 --bind 127.0.0.1
  goto :end
)
where py >nul 2>&1
if %errorlevel% equ 0 (
  echo [OK] py launcher...
  py -m http.server 5500 --bind 127.0.0.1
  goto :end
)

echo [ERROR] Na Node na Python PATH pe mile.
echo Node.js LTS install karo: https://nodejs.org  ^(backend ke liye bhi chahiye^)
pause
exit /b 1

:end
pause
