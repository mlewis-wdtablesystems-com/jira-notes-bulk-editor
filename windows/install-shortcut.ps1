# Install Customer notes on Ctrl+Shift+Q, the same way Electronics Engineering
# Assistant uses a Windows shortcut key for Ctrl+Shift+A.
# Pressing the key starts the sheet and opens it in the browser.
param(
  [string]$Hotkey = "CTRL+SHIFT+Q"
)

$ErrorActionPreference = "Stop"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$hotkeyScript = Join-Path $PSScriptRoot "hotkey.ps1"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$data = Join-Path $repo ".data"
$statusFile = Join-Path $data "hotkey.status"
New-Item -ItemType Directory -Force -Path $data | Out-Null

$startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu"
$programs = Join-Path $startMenu "Programs"
$startup = Join-Path $programs "Startup"
$desktop = [Environment]::GetFolderPath("Desktop")
New-Item -ItemType Directory -Force -Path $startup | Out-Null

function ConvertTo-WshHotkey([string]$Text) {
  $parts = @()
  foreach ($part in ($Text -split "\+" | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
    switch ($part.ToUpperInvariant()) {
      "CTRL" { $parts += "Ctrl" }
      "CONTROL" { $parts += "Ctrl" }
      "SHIFT" { $parts += "Shift" }
      "ALT" { $parts += "Alt" }
      default { $parts += $part.Substring(0, 1).ToUpperInvariant() + $part.Substring(1).ToLowerInvariant() }
    }
  }
  return ($parts -join "+")
}

$wshHotkey = ConvertTo-WshHotkey $Hotkey
$bat = Join-Path $PSScriptRoot "customer-notes.bat"

function Stop-HotkeyHost {
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine -like "*windows\hotkey.ps1*"
  } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 400
}

function New-CustomerNotesShortcut([string]$Path, [string]$TargetPath, [string]$TargetArgs, [string]$ShortcutKey) {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($Path)
  $shortcut.TargetPath = $TargetPath
  $shortcut.Arguments = $TargetArgs
  $shortcut.WorkingDirectory = $repo
  $shortcut.WindowStyle = 7
  $shortcut.Description = "Open Customer notes in the browser ($Hotkey)"
  if ($ShortcutKey) {
    $shortcut.Hotkey = $ShortcutKey
  }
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
  Write-Host "Restarting Windows Explorer so it loads the shortcut key. Open folder windows will close."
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

# Windows only fires a shortcut key from the Desktop or the Start Menu folder
# itself, not from a Programs subfolder. Electronics Engineering Assistant's
# Ctrl+Shift+A shortcut works for that reason.
$startMenuShortcut = Join-Path $startMenu "Customer notes.lnk"
$desktopShortcut = Join-Path $desktop "Customer notes.lnk"
$oldProgramsShortcut = Join-Path $programs "Customer notes.lnk"
if (Test-Path $oldProgramsShortcut) {
  Remove-Item $oldProgramsShortcut -Force
}
New-CustomerNotesShortcut $desktopShortcut $bat "" $wshHotkey
New-CustomerNotesShortcut $startMenuShortcut $bat "" ""
New-CustomerNotesShortcut (Join-Path $startup "Customer notes hotkey.lnk") $powershell "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$hotkeyScript`" -Hotkey $Hotkey" ""

Restart-Explorer
$status = Start-HotkeyHost

Write-Host "Desktop shortcut: $desktopShortcut"
Write-Host "Start menu shortcut: $startMenuShortcut"
Write-Host "Shortcut key: $wshHotkey"
Write-Host "Ctrl+Shift+A still belongs to Electronics Engineering Assistant."
if ($status -eq "ok" -or $status -eq "busy") {
  Write-Host "Press $wshHotkey to open Customer notes in the browser."
  Write-Host "The first press starts the server. Later presses only open the sheet."
  if ($status -eq "busy") {
    Write-Host "Windows registered the shortcut key, the same way it does for Electronics Engineering Assistant."
  }
} else {
  Write-Host "The shortcut files were created, but the key listener did not start. See $data\hotkey.log"
  Write-Host "Sign out and back in, then press $wshHotkey."
  exit 1
}
