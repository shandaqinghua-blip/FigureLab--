@echo off
setlocal
title FigureLab

rem Resolve the project directory even when launched from another folder.
pushd "%~dp0" || goto :directory_error
node.exe --eval "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>&1
if errorlevel 1 goto :node_error

echo Starting FigureLab. Press Ctrl+C to stop.
node.exe agent-server.mjs --open
set "launch_status=%errorlevel%"
popd
if "%launch_status%"=="0" exit /b 0
echo FigureLab could not start. See the message above.
pause
exit /b %launch_status%

:node_error
popd
echo FigureLab needs Node.js 22 or newer on PATH.
pause
exit /b 1

:directory_error
echo Could not open the FigureLab project directory.
pause
exit /b 1
