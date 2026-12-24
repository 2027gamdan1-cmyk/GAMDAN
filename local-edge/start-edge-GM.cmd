@echo off
chcp 65001 >nul
setlocal
set "EDGE_DIR=%~dp0"
set "EDGE_ENV_FILE=%EDGE_DIR%.env.edge.GM"
set "LOG_DIR=%EDGE_DIR%logs"
set "LOG_FILE=%LOG_DIR%\edge-GM.log"

if not exist "%EDGE_ENV_FILE%" (
  echo [AlNadary Edge GM] Missing %EDGE_ENV_FILE%
  echo Copy .env.edge.GM.example to .env.edge.GM and fill in SUPABASE_ANON_KEY and EDGE_SHARED_SECRET.
  pause
  exit /b 1
)

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

:: Simple startup log rotation at 10 MB
if exist "%LOG_FILE%" (
  for %%A in ("%LOG_FILE%") do (
    if %%~zA GTR 10485760 (
      move /Y "%LOG_FILE%" "%LOG_FILE%.1" >nul
    )
  )
)

echo [%date% %time%] Starting AlNadary Local Edge (GM)...>> "%LOG_FILE%"
cd /d "%EDGE_DIR%"
node "%EDGE_DIR%src\server.mjs" >> "%LOG_FILE%" 2>&1
