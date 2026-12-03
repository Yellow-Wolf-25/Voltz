@echo off
echo ============================================================
echo   VOLTZ - Prediction Markets (5m/15m/1h) ^& Perps
echo ============================================================
echo Starting Backend Matching Engine (Port 4000) and Web App (Port 3000)...
start "Volt Backend Engine" cmd /k "cd /d %~dp0backend && npm.cmd run dev"
timeout /t 2 /nobreak >nul
start "Volt Web App" cmd /k "cd /d %~dp0web && npm.cmd run dev"
echo Both services starting! Open http://localhost:3000 in your browser.
