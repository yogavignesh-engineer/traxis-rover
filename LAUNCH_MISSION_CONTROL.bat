@echo off
title TRAXIS MISSION CONTROL
color 0A

:: ═══════════════════════════════════════════════════════════
:: TRAXIS - ONE-CLICK MISSION CONTROL LAUNCHER
:: ═══════════════════════════════════════════════════════════
:: Starts backend + frontend, waits for boot, then opens
:: Chrome in true fullscreen on your TERIXS profile.
::
:: Press Alt+F4 to close Chrome. Press any key in this
:: window to shut down all servers.
:: ═══════════════════════════════════════════════════════════

:: ─── CONFIGURATION ───────────────────────────────────────
set DASHBOARD_URL=http://localhost:5173/
set BACKEND_PORT=3001
set PROFILE_DIR=Profile 10
set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
set PROJECT_ROOT=%~dp0

:: ─── BANNER ──────────────────────────────────────────────
echo.
echo  ========================================================
echo                TRAXIS MISSION CONTROL
echo          AUTONOMOUS ROVER COMMAND SYSTEM
echo  ========================================================
echo.

:: ─── STEP 1: KILL ONLY STALE SERVERS ON OUR PORTS ───────
echo  [1/4] Freeing ports %BACKEND_PORT% and 5173...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%BACKEND_PORT% " ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>&1
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":5173 " ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>&1
timeout /t 2 /nobreak >nul
echo        Ports freed.
echo.

:: ─── STEP 2: START BACKEND ──────────────────────────────
echo  [2/4] Starting backend server (port %BACKEND_PORT%)...
start "TRAXIS-BACKEND" /min cmd /k "cd /d %PROJECT_ROOT%rover-backend && node server_elite.js"
echo        Backend launching...

:: Wait for backend to be ready (poll port 3001, max 30s)
set /a TRIES=0
:WAIT_BACKEND
set /a TRIES+=1
if %TRIES% GTR 30 (
    echo        ERROR: Backend failed to start after 30 seconds!
    pause
    exit /b 1
)
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('localhost', %BACKEND_PORT%); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto WAIT_BACKEND
echo        Backend is ONLINE. (took %TRIES%s)
echo.

:: ─── STEP 2b: START GHOST ROVER SIMULATOR ───────────────
echo  [2b]  Starting Ghost Rover Simulator...
start "TRAXIS-SIMULATOR" /min cmd /k "cd /d %PROJECT_ROOT%rover-backend && node sim_rover_demo.js"
echo        Simulator running (dashboard will show ONLINE).
echo.

:: ─── STEP 3: START FRONTEND ─────────────────────────────
echo  [3/4] Starting frontend dev server (port 5173)...
start "TRAXIS-FRONTEND" /min cmd /k "cd /d %PROJECT_ROOT%rover-mission-control && npx vite --host"
echo        Frontend launching...

:: Wait for frontend to be ready (poll port 5173, max 30s)
set /a TRIES=0
:WAIT_FRONTEND
set /a TRIES+=1
if %TRIES% GTR 30 (
    echo        ERROR: Frontend failed to start after 30 seconds!
    pause
    exit /b 1
)
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('localhost', 5173); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto WAIT_FRONTEND
echo        Frontend is ONLINE. (took %TRIES%s)
echo.

:: ─── STEP 4: LAUNCH CHROME ──────────────────────────────
echo  [4/4] Launching Mission Control in Chrome...
echo        Profile: %PROFILE_DIR%

:: Use --start-fullscreen with --new-window to force true F11 fullscreen
:: even if Chrome is already running with this profile
start "" "%CHROME_PATH%" --profile-directory="%PROFILE_DIR%" --new-window --start-fullscreen "%DASHBOARD_URL%"

:: Wait for Chrome to render, then send F11 as backup to guarantee true fullscreen
timeout /t 3 /nobreak >nul
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; Start-Sleep -Milliseconds 500; [System.Windows.Forms.SendKeys]::SendWait('{F11}')" >nul 2>&1

echo.
echo  ========================================================
echo.
echo    ALL SYSTEMS GO. MISSION CONTROL IS LIVE.
echo.
echo    Backend:  http://localhost:%BACKEND_PORT%
echo    Frontend: %DASHBOARD_URL%
echo    Chrome:   True Fullscreen (F11)
echo.
echo    Press any key HERE to shut down all servers.
echo.
echo  ========================================================
echo.
pause

:: ─── CLEANUP ON EXIT ─────────────────────────────────────
echo.
echo  Shutting down servers...
taskkill /FI "WINDOWTITLE eq TRAXIS-BACKEND*" /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq TRAXIS-FRONTEND*" /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq TRAXIS-SIMULATOR*" /F >nul 2>&1
taskkill /F /IM node.exe >nul 2>&1
echo  All servers stopped. Goodbye.
timeout /t 2 >nul
