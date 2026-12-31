@echo off
title BuildPark
cd /d "%~dp0"
set PY=
py -3 -c "import sys;sys.exit(sys.version_info<(3,11))" >nul 2>nul && set PY=py -3
if not defined PY python -c "import sys;sys.exit(sys.version_info<(3,11))" >nul 2>nul && set PY=python
if not defined PY goto nopython
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
echo Getting ready. The first time takes a minute or two and needs internet.
.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failed
.venv\Scripts\python.exe start.py %*
pause
exit /b
:nopython
echo BuildPark needs Python 3.11 or newer.
echo Install it from the page that opens, tick "Add python.exe to PATH", then run this again.
start "" https://www.python.org/downloads/
pause
exit /b 1
:failed
echo Setup did not finish. Check your internet connection and run this again.
pause
exit /b 1
