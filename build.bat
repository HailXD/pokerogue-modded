@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules" bun install --linker=hoisted
set NODE_ENV=beta
set VITE_BYPASS_LOGIN=1
set SKIP_ASSET_COPY=1
bun run build:beta
if errorlevel 1 (
  pause
  exit /b 1
)
