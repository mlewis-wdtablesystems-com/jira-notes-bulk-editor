# Create a Start menu shortcut that starts Customer notes.
# Windows only registers the hotkey for shortcuts on the Desktop or in the Start menu.
param(
  [string]$Hotkey = "CTRL+SHIFT+Q"
)

$ErrorActionPreference = "Stop"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$launcher = Join-Path $PSScriptRoot "start-customer-notes.ps1"
$programs = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
New-Item -ItemType Directory -Force -Path $programs | Out-Null

$lnkPath = Join-Path $programs "Customer notes.lnk"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($lnkPath)
$shortcut.TargetPath = $powershell
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcher`""
$shortcut.WorkingDirectory = $repo
$shortcut.WindowStyle = 7
$shortcut.Description = "Start Customer notes"
$shortcut.Hotkey = $Hotkey
$shortcut.Save()

Write-Host "Created $lnkPath"
Write-Host "Press $Hotkey to start Customer notes."
Write-Host "The first press installs dependencies if needed, then opens http://127.0.0.1:43123."
Write-Host "Later presses only open the sheet while that server is still running."
Write-Host "If the key does nothing, sign out of Windows and back in."
Write-Host "If another shortcut already uses this key, pick a different one: .\windows\install-shortcut.ps1 -Hotkey CTRL+SHIFT+N"
