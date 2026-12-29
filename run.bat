@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  call "%~dp0build.bat"
  if errorlevel 1 exit /b 1
)
bun scripts/serve-local.js
if errorlevel 1 (
  pause
  exit /b 1
)
