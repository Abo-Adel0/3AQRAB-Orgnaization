@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1 || goto :node
where npm.cmd >nul 2>&1 || goto :node
node setup-local.js
if errorlevel 1 goto :failed
if not exist node_modules\.package-lock.json goto :install
node -e "for(const name of Object.keys(require('./package.json').dependencies))require.resolve(name)" 2>nul
if not errorlevel 1 goto :start
:install
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto :failed
:start
call npm.cmd start
if errorlevel 1 goto :failed
exit /b 0
:node
echo Install Node.js 24 with npm, then reopen this file.
:failed
pause
exit /b 1
