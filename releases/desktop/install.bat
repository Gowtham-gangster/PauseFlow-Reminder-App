@echo off
setlocal enabledelayedexpansion

echo ==============================================================================
echo                      PauseFlow Windows Installer
echo ==============================================================================
echo.

set "SCRIPT_DIR=%~dp0"
set "INSTALLER_PATH="

REM 1. Locate the PauseFlow Windows NSIS Setup executable
if exist "%SCRIPT_DIR%PauseFlow-Setup-1.0.0.exe" (
    set "INSTALLER_PATH=%SCRIPT_DIR%PauseFlow-Setup-1.0.0.exe"
) else if exist "%SCRIPT_DIR%desktop\PauseFlow-Setup-1.0.0.exe" (
    set "INSTALLER_PATH=%SCRIPT_DIR%desktop\PauseFlow-Setup-1.0.0.exe"
) else if exist "%SCRIPT_DIR%..\desktop\PauseFlow-Setup-1.0.0.exe" (
    set "INSTALLER_PATH=%SCRIPT_DIR%..\desktop\PauseFlow-Setup-1.0.0.exe"
) else if exist "%SCRIPT_DIR%..\..\dist-electron\PauseFlow-Setup-1.0.0.exe" (
    set "INSTALLER_PATH=%SCRIPT_DIR%..\..\dist-electron\PauseFlow-Setup-1.0.0.exe"
) else if exist "releases\desktop\PauseFlow-Setup-1.0.0.exe" (
    set "INSTALLER_PATH=releases\desktop\PauseFlow-Setup-1.0.0.exe"
)

REM 2. Validate installer file presence
if not defined INSTALLER_PATH (
    echo [ERROR] PauseFlow Windows installer not found!
    echo Expected: releases\desktop\PauseFlow-Setup-1.0.0.exe
    echo.
    echo Please ensure the release package has been built with 'npm run dist:win'.
    echo.
    pause
    exit /b 1
)

if not exist "%INSTALLER_PATH%" (
    echo [ERROR] Installer file does not exist: %INSTALLER_PATH%
    echo.
    pause
    exit /b 1
)

REM 3. Calculate SHA-256 Checksum at runtime via PowerShell environment variable
echo Calculating installer SHA-256 Checksum...
set "INSTALLER_HASH="
for /f "usebackq tokens=*" %%H in (`powershell -NoProfile -Command "(Get-FileHash -LiteralPath $env:INSTALLER_PATH -Algorithm SHA256).Hash" 2^>nul`) do (
    set "INSTALLER_HASH=%%H"
)

if not defined INSTALLER_HASH (
    set "INSTALLER_HASH=Unknown (PowerShell unavailable)"
)

echo.
echo ==============================================================================
echo   Installer: %INSTALLER_PATH%
echo   SHA-256:   %INSTALLER_HASH%
echo ==============================================================================
echo.

REM 4. Ask for user confirmation
set "CONFIRM="
set /p "CONFIRM=Install PauseFlow on this Windows computer? (Y/N): "
if not defined CONFIRM set "CONFIRM=N"
if /i not "!CONFIRM!"=="Y" (
    echo.
    echo [INFO] Installation cancelled by user.
    echo.
    pause
    exit /b 0
)

echo.
echo [1/2] Launching PauseFlow Setup wizard...
echo (Please complete the installation steps in the setup window...)
start /wait "" "%INSTALLER_PATH%"
set "EXIT_CODE=%errorlevel%"

echo.
echo [2/2] Verifying installation...

REM Check installed executable path
set "INSTALLED_EXE="
if exist "%LOCALAPPDATA%\Programs\PauseFlow\PauseFlow.exe" (
    set "INSTALLED_EXE=%LOCALAPPDATA%\Programs\PauseFlow\PauseFlow.exe"
) else if exist "%LOCALAPPDATA%\Programs\pauseflow\PauseFlow.exe" (
    set "INSTALLED_EXE=%LOCALAPPDATA%\Programs\pauseflow\PauseFlow.exe"
) else if exist "%ProgramFiles%\PauseFlow\PauseFlow.exe" (
    set "INSTALLED_EXE=%ProgramFiles%\PauseFlow\PauseFlow.exe"
)

if defined INSTALLED_EXE (
    echo.
    echo ==============================================================================
    echo   Installation completed successfully!
    echo   Installed Path: !INSTALLED_EXE!
    echo ==============================================================================
    echo.
) else (
    echo.
    echo [WARNING] Setup finished, but PauseFlow executable was not detected at:
    echo %LOCALAPPDATA%\Programs\PauseFlow\PauseFlow.exe
    echo (If you selected a custom folder, PauseFlow was installed there.)
    echo.
)

pause
