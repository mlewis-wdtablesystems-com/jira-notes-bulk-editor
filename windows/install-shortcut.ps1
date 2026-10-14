# Install Customer notes on Ctrl+Shift+Q.
# Ctrl+Shift+A stays with Electronics Engineering Assistant.
# The old Start menu shortcut key was not registered by Windows, so this
# listens for the key at sign-in instead.
param(
  [string]$Hotkey = "CTRL+SHIFT+Q"
)

$ErrorActionPreference = "Stop"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$launcher = Join-Path $PSScriptRoot "start-customer-notes.ps1"
$hotkeyScript = Join-Path $PSScriptRoot "hotkey.ps1"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$data = Join-Path $repo ".data"
$statusFile = Join-Path $data "hotkey.status"
New-Item -ItemType Directory -Force -Path $data | Out-Null

$programs = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$startup = Join-Path $programs "Startup"
$desktop = [Environment]::GetFolderPath("Desktop")
New-Item -ItemType Directory -Force -Path $startup | Out-Null

$oldStartMenu = Join-Path $programs "Customer notes.lnk"
if (Test-Path $oldStartMenu) {
  Remove-Item $oldStartMenu -Force
}

function Stop-HotkeyHost {
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine -like "*windows\hotkey.ps1*"
  } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 400
}

function New-CustomerNotesShortcut([string]$Path, [string]$TargetArgs) {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($Path)
  $shortcut.TargetPath = $powershell
  $shortcut.Arguments = $TargetArgs
  $shortcut.WorkingDirectory = $repo
  $shortcut.WindowStyle = 1
  $shortcut.Description = "Customer notes ($Hotkey)"
  $shortcut.Save()
}

function Start-HotkeyHost {
  if (Test-Path $statusFile) {
    Remove-Item $statusFile -Force
  }
  Start-Process -FilePath $powershell -ArgumentList "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$hotkeyScript`" -Hotkey $Hotkey" -WorkingDirectory $repo | Out-Null
  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    if (Test-Path $statusFile) {
      return (Get-Content -Path $statusFile -Raw).Trim()
    }
    Start-Sleep -Milliseconds 200
  }
  return "timeout"
}

function Restart-Explorer {
  Write-Host "Restarting Windows Explorer so it releases the old shortcut key. Open folder windows will close."
  Stop-Process -Name explorer -Force
  $deadline = (Get-Date).AddSeconds(15)
  while ((Get-Date) -lt $deadline) {
    if (Get-Process -Name explorer -ErrorAction SilentlyContinue) {
      Start-Sleep -Seconds 2
      return
    }
    Start-Sleep -Milliseconds 300
  }
  Start-Process explorer.exe
  Start-Sleep -Seconds 2
}

Stop-HotkeyHost

New-CustomerNotesShortcut (Join-Path $desktop "Customer notes.lnk") "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcher`""
New-CustomerNotesShortcut (Join-Path $startup "Customer notes hotkey.lnk") "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$hotkeyScript`" -Hotkey $Hotkey"

$status = Start-HotkeyHost
if ($status -ne "ok") {
  Stop-HotkeyHost
  Restart-Explorer
  $status = Start-HotkeyHost
}

Write-Host "Desktop shortcut: $desktop\Customer notes.lnk"
Write-Host "Ctrl+Shift+A still belongs to Electronics Engineering Assistant."
if ($status -eq "ok") {
  Write-Host "Press $Hotkey to open Customer notes."
  Write-Host "The first press starts the server. Later presses only open the sheet."
} elseif ($status -eq "busy") {
  Write-Host "$Hotkey is already used by another program, so Customer notes did not take it."
  Write-Host "Run this with a free key, for example:"
  Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-shortcut.ps1 -Hotkey CTRL+SHIFT+N"
  exit 1
} else {
  Write-Host "The shortcut listener did not start. See $data\hotkey.log"
  exit 1
}
