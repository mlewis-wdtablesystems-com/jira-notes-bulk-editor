@echo off
rem Double-click or Ctrl+Shift+Q entry point. Starts the sheet and opens the browser.
cd /d "%~dp0\.."
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0start-customer-notes.ps1" %*
