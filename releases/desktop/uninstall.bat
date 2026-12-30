@echo off
setlocal enabledelayedexpansion

echo ==============================================================================
echo                     PauseFlow Windows Uninstaller
echo ==============================================================================
echo.

set "INSTALL_DIR="
if exist "%LOCALAPPDATA%\Programs\PauseFlow\Uninstall PauseFlow.exe" set "INSTALL_DIR=%LOCALAPPDATA%\Programs\PauseFlow"
if not defined INSTALL_DIR if exist "%ProgramFiles%\PauseFlow\Uninstall PauseFlow.exe" set "INSTALL_DIR=%ProgramFiles%\PauseFlow"

REM Setup lets you choose the folder, so also ask Windows where it went
if not defined INSTALL_DIR (
    for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "$k = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue; $u = $k | Where-Object { $_.DisplayName -like 'PauseFlow*' } | Select-Object -First 1 -ExpandProperty UninstallString; if ($u -match '^.([^\x22]+)\\[^\\\x22]+\.exe') { $Matches[1] }" 2^>nul`) do set "INSTALL_DIR=%%D"
)

if not defined INSTALL_DIR (
    echo [INFO] PauseFlow is not installed on this computer.
    echo.
    pause
    exit /b 0
)

echo Installed in: !INSTALL_DIR!
echo Your settings and sign-in are kept, so reinstalling picks up where you left off.
echo.
set "CONFIRM=N"
set /p "CONFIRM=Uninstall PauseFlow? (Y/N): "
if /i not "!CONFIRM!"=="Y" (
    echo.
    echo [INFO] Uninstallation cancelled.
    echo.
    pause
    exit /b 0
)

echo.
echo [1/3] Closing PauseFlow if it is running...
taskkill /F /IM PauseFlow.exe >nul 2>&1
timeout /t 2 /nobreak >nul 2>&1
if exist "!INSTALL_DIR!\resources\app\node_modules" rmdir /s /q "\\?\!INSTALL_DIR!\resources\app\node_modules"

echo [2/3] Running the uninstaller. Please finish the steps in its window...
REM _?= keeps the uninstaller in place so this script can wait for it. It must be last and unquoted.
start /wait "" "!INSTALL_DIR!\Uninstall PauseFlow.exe" _?=!INSTALL_DIR!

echo.
if exist "!INSTALL_DIR!\PauseFlow.exe" (
    echo [WARNING] PauseFlow is still installed. The uninstaller was cancelled or failed.
    echo.
    pause
    exit /b 1
)

echo [3/3] Removing the start-with-Windows entry and leftover files...
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "com.pauseflow.desktop" /f >nul 2>&1
del /f /q "!INSTALL_DIR!\Uninstall PauseFlow.exe" >nul 2>&1
rmdir "!INSTALL_DIR!" >nul 2>&1

echo.
echo ==============================================================================
echo   PauseFlow has been uninstalled.
echo ==============================================================================
echo.
pause
exit /b 0
