@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Iniciando servidor Fab's Bar em http://localhost:3000 ...
start "" "http://localhost:3000"
where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  node server.js
) else if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" server.js
) else (
  echo [ERRO] Node.js nao encontrado. Instale o Node.js em https://nodejs.org/
)
pause
