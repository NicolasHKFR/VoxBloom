@echo off
setlocal EnableExtensions
title VOXBLOOM launcher

set "ROOT=%~dp0"
set "APP=%ROOT%voxbloom-app"
set "PORT=4173"
set "URL=http://127.0.0.1:%PORT%/"

if not exist "%APP%\package.json" (
  echo [VOXBLOOM] App folder not found: "%APP%"
  exit /b 1
)

echo [VOXBLOOM] Stopping existing app on port %PORT%...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { try { Stop-Process -Id $_ -Force -ErrorAction Stop; Write-Host ('[VOXBLOOM] Stopped PID ' + $_) } catch {} }"

pushd "%APP%"

where npm >nul 2>nul
if errorlevel 1 (
  echo [VOXBLOOM] npm not found in PATH.
  popd
  exit /b 1
)

if not exist "node_modules\" (
  echo [VOXBLOOM] Installing dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [VOXBLOOM] npm install failed.
    popd
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [VOXBLOOM] Building app ^(first run^)...
  call npm run build
  if errorlevel 1 (
    echo [VOXBLOOM] Build failed.
    popd
    exit /b 1
  )
)

echo [VOXBLOOM] Starting app at %URL%
start "VOXBLOOM" cmd /k "cd /d ""%APP%"" && npm run preview -- --port %PORT% --host 127.0.0.1"

echo [VOXBLOOM] Waiting for server...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='%URL%'; for($i=0;$i -lt 40;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 2; if($r.StatusCode -eq 200){ exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"
if errorlevel 1 (
  echo [VOXBLOOM] Server did not respond yet. Check the VOXBLOOM window.
  popd
  endlocal
  exit /b 1
)

start "" "%URL%"
echo [VOXBLOOM] Running: %URL%
echo [VOXBLOOM] Close the VOXBLOOM window or run this script again to restart.
popd
endlocal
exit /b 0
