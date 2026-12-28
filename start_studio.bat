@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting HybridCut Studio on http://127.0.0.1:3777 ...
start "" "http://127.0.0.1:3777"
node server.mjs
pause
