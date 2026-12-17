@echo off
setlocal
title Stop Thorium Classic

set "REPO_DIR=%~dp0"
if "%REPO_DIR:~-1%"=="\" set "REPO_DIR=%REPO_DIR:~0,-1%"

echo Stopping all Thorium Classic processes under:
echo   %REPO_DIR%
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$repo = [regex]::Escape($env:REPO_DIR);" ^
  "$self = $PID;" ^
  "$parent = (Get-CimInstance Win32_Process -Filter ('ProcessId=' + $self)).ParentProcessId;" ^
  "$names = @('node.exe','electron.exe','esbuild.exe','Thorium.exe');" ^
  "$targets = @(Get-CimInstance Win32_Process | Where-Object {" ^
  "  $_.ProcessId -ne $self -and $_.ProcessId -ne $parent -and (" ^
  "    $_.Name -ieq 'Thorium.exe' -or" ^
  "    ($names -contains $_.Name -and (($_.CommandLine -and $_.CommandLine -match $repo) -or ($_.ExecutablePath -and $_.ExecutablePath -match $repo))) -or" ^
  "    ($_.Name -ieq 'cmd.exe' -and $_.CommandLine -and $_.CommandLine -match 'launch-thorium\.bat')" ^
  "  )" ^
  "});" ^
  "if (-not $targets) { Write-Host 'No running Thorium Classic processes found.'; exit 0 }" ^
  "foreach ($p in $targets) {" ^
  "  Write-Host ('  Killing [' + $p.ProcessId + '] ' + $p.Name);" ^
  "  cmd /c ('taskkill /F /T /PID ' + $p.ProcessId + ' >nul 2>&1');" ^
  "}" ^
  "Write-Host ('Done. Stopped ' + $targets.Count + ' process(es).');"

taskkill /F /FI "WINDOWTITLE eq Thorium Classic Launcher*" >nul 2>&1

echo.
timeout /t 2 /nobreak >nul
endlocal
