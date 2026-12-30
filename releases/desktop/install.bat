@echo off
setlocal enabledelayedexpansion

echo ==============================================================================
echo                      PauseFlow Windows Installer
echo ==============================================================================
echo.

set "SCRIPT_DIR=%~dp0"
set "SETUP_NAME=PauseFlow-Setup-1.0.0.exe"
set "INSTALL_DIR=%LOCALAPPDATA%\Programs\PauseFlow"
set "INSTALLER_PATH="

REM 1. Find the setup file: next to this script first, then the build folder
for %%P in ("%SCRIPT_DIR%%SETUP_NAME%" "%SCRIPT_DIR%desktop\%SETUP_NAME%" "%SCRIPT_DIR%..\..\dist-electron\%SETUP_NAME%") do (
    if not defined INSTALLER_PATH if exist "%%~fP" set "INSTALLER_PATH=%%~fP"
)

if not defined INSTALLER_PATH (
    echo [ERROR] %SETUP_NAME% was not found.
    echo Put it in the same folder as this script, or build it with 'npm run dist:win'.
    echo.
    pause
    exit /b 1
)

REM 2. Show the checksum so it can be compared with the one from whoever sent the file
echo Calculating installer SHA-256 checksum...
set "INSTALLER_HASH=Unknown (PowerShell unavailable)"
for /f "usebackq tokens=*" %%H in (`powershell -NoProfile -Command "(Get-FileHash -LiteralPath $env:INSTALLER_PATH -Algorithm SHA256).Hash" 2^>nul`) do set "INSTALLER_HASH=%%H"

echo.
echo   Installer: !INSTALLER_PATH!
echo   SHA-256:   !INSTALLER_HASH!
echo.

set "CONFIRM=N"
set /p "CONFIRM=Install or update PauseFlow on this computer? (Y/N): "
if /i not "!CONFIRM!"=="Y" (
    echo.
    echo [INFO] Installation cancelled.
    echo.
    pause
    exit /b 0
)

REM 3. A running or older copy can block the update
echo.
echo [1/3] Closing PauseFlow if it is running...
taskkill /F /IM PauseFlow.exe >nul 2>&1
timeout /t 2 /nobreak >nul 2>&1

REM Older builds shipped an unused node_modules folder whose long file paths
REM make setup fail with "Failed to uninstall old application files".
if exist "%INSTALL_DIR%\resources\app\node_modules" (
    echo [2/3] Removing unused files left by an older version...
    rmdir /s /q "\\?\%INSTALL_DIR%\resources\app\node_modules"
) else (
    echo [2/3] No leftover files from an older version.
)

echo [3/3] Running PauseFlow Setup. Please finish the steps in the setup window...
start /wait "" "!INSTALLER_PATH!"
set "EXIT_CODE=!errorlevel!"

echo.
if not "!EXIT_CODE!"=="0" (
    echo [ERROR] Setup did not finish ^(exit code !EXIT_CODE!^). PauseFlow was not updated.
    echo Restart the computer and run this script again.
) else (
    echo ==============================================================================
    echo   PauseFlow is installed.
    if exist "%INSTALL_DIR%\PauseFlow.exe" echo   Location: %INSTALL_DIR%
    echo   Open it once and sign in. It then starts with Windows and stays in the tray.
    echo ==============================================================================
)
echo.
pause
exit /b !EXIT_CODE!
