@echo off
setlocal enabledelayedexpansion

echo ==============================================================================
echo                     PauseFlow Windows Uninstaller
echo ==============================================================================
echo.

set "SCRIPT_DIR=%~dp0"
set "UNINSTALLER_EXE="

REM 1. Locate the installed PauseFlow uninstaller
if exist "%LOCALAPPDATA%\Programs\PauseFlow\Uninstall PauseFlow.exe" (
    set "UNINSTALLER_EXE=%LOCALAPPDATA%\Programs\PauseFlow\Uninstall PauseFlow.exe"
) else if exist "%LOCALAPPDATA%\Programs\pauseflow\Uninstall PauseFlow.exe" (
    set "UNINSTALLER_EXE=%LOCALAPPDATA%\Programs\pauseflow\Uninstall PauseFlow.exe"
) else if exist "%ProgramFiles%\PauseFlow\Uninstall PauseFlow.exe" (
    set "UNINSTALLER_EXE=%ProgramFiles%\PauseFlow\Uninstall PauseFlow.exe"
)

REM Check Registry if not found in standard directories
if not defined UNINSTALLER_EXE (
    for /f "tokens=2*" %%A in ('reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\com.pauseflow.desktop" /v "UninstallString" 2^>nul') do (
        set "RAW_UNINSTALL=%%B"
        REM Strip quotes
        set "RAW_UNINSTALL=!RAW_UNINSTALL:"=!"
        if exist "!RAW_UNINSTALL!" set "UNINSTALLER_EXE=!RAW_UNINSTALL!"
    )
)

if not defined UNINSTALLER_EXE (
    for /f "tokens=2*" %%A in ('reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PauseFlow" /v "UninstallString" 2^>nul') do (
        set "RAW_UNINSTALL=%%B"
        set "RAW_UNINSTALL=!RAW_UNINSTALL:"=!"
        if exist "!RAW_UNINSTALL!" set "UNINSTALLER_EXE=!RAW_UNINSTALL!"
    )
)

REM 2. Handle not installed case cleanly
if not defined UNINSTALLER_EXE (
    echo [INFO] PauseFlow is not currently installed on this system.
    echo.
    pause
    exit /b 0
)

echo Located Uninstaller:
echo %UNINSTALLER_EXE%
echo.

REM 3. Ask for confirmation
set /p "CONFIRM=Uninstall PauseFlow from this Windows computer? (Y/N): "
if /i not "!CONFIRM!"=="Y" (
    echo.
    echo [INFO] Uninstallation cancelled by user.
    echo.
    pause
    exit /b 0
)

echo.
echo [1/2] Closing any running PauseFlow instances...
taskkill /F /IM PauseFlow.exe >nul 2>&1
timeout /t 1 /nobreak >nul 2>&1

echo.
echo [2/2] Launching PauseFlow Uninstaller wizard...
start /wait "" "%UNINSTALLER_EXE%"

echo.
REM 4. Verify uninstallation
if exist "%UNINSTALLER_EXE%" (
    echo [WARNING] Uninstallation was cancelled or files remain.
) else (
    echo ==============================================================================
    echo   PauseFlow has been successfully uninstalled from this computer.
    echo ==============================================================================
)
echo.

pause
