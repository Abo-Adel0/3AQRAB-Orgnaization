@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 or later, then try again. & pause & exit /b 1)
node server.js
if errorlevel 1 pause
