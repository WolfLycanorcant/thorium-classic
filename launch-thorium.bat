@echo off
setlocal
title Thorium Classic Launcher
cd /d "%~dp0"

echo ============================================
echo          Thorium Classic v4.7.0
echo ============================================
echo.
echo   [1] Browser  (http://localhost:3005)
echo   [2] Electron Desktop App
echo.
choice /c 12 /n /d 1 /t 8 /m "Select launch mode [1/2] (defaults to 1 in 8s): "
set "MODE=%errorlevel%"

if "%MODE%"=="2" goto :electron

:browser
echo.
echo Starting Thorium Classic dev client (port 3005) and server (port 3006)...
echo Open http://localhost:3005 once ready. Press Ctrl+C to stop.
echo.
set "PORT=3006"
call npm start
goto :done

:electron
echo.
if not exist "build\electron.js" (
  echo build\electron.js not found. Building client, server, and env first...
  call npm run build:client || goto :error
  call npm run build:server || goto :error
  call npm run build:env || goto :error
  copy /Y package.json build\package.json >nul || goto :error
  echo.
)
echo Starting Thorium Classic in Electron... Press Ctrl+C to stop.
echo.
set "BROWSER=none"
set "PORT=3006"
call npx npm-run-all --parallel -l start:client start:server watch:electron
goto :done

:error
echo.
echo Build failed. See errors above.
pause
exit /b 1

:done
if errorlevel 1 (
  echo.
  echo Thorium exited with an error (code %errorlevel%).
  pause
)
endlocal
