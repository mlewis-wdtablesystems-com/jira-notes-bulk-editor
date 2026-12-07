# Start Customer notes and open the sheet.
# The browser opens only after http://127.0.0.1:43123 returns a page.
# On Windows, `next dev -H ::` can accept a port check and then reset the browser.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$port = 43123
$url = "http://127.0.0.1:$port"
$data = Join-Path $repo ".data"
$log = Join-Path $data "launcher.log"
$serverLog = Join-Path $data "server.log"
$lock = Join-Path $data "launcher.lock"

New-Item -ItemType Directory -Force -Path $data | Out-Null

function Add-NodeToPath {
  $candidates = @(
    (Join-Path $env:ProgramFiles "nodejs"),
    (Join-Path ${env:ProgramFiles(x86)} "nodejs"),
    (Join-Path $env:LOCALAPPDATA "Programs\nodejs")
  )
  foreach ($dir in $candidates) {
    if ($dir -and (Test-Path (Join-Path $dir "node.exe"))) {
      $env:Path = "$dir;$env:Path"
      return $dir
    }
  }
  return $null
}

$nodeDir = Add-NodeToPath

function Write-Log([string]$Message) {
  $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
  Add-Content -Path $log -Value $line
}

function Show-Error([string]$Message) {
  Write-Log "ERROR $Message"
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Message, "Customer notes") | Out-Null
}

function Get-ServerLogTail {
  if (-not (Test-Path $serverLog)) {
    return "No server log was written."
  }
  $lines = Get-Content -Path $serverLog -Tail 25 -ErrorAction SilentlyContinue
  if (-not $lines) {
    return "The server log is empty."
  }
  return ($lines -join [Environment]::NewLine)
}

function Test-PageReady {
  # Talk to 127.0.0.1 directly. HttpWebRequest follows the corporate proxy and
  # waits there while the local server is already up.
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect("127.0.0.1", $port, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(1500)) {
      return $false
    }
    try {
      $client.EndConnect($wait)
    } catch {
      return $false
    }
    if (-not $client.Connected) {
      return $false
    }
    $stream = $client.GetStream()
    $stream.ReadTimeout = 20000
    $payload = [System.Text.Encoding]::ASCII.GetBytes("GET / HTTP/1.0`r`nHost: 127.0.0.1`r`nConnection: close`r`n`r`n")
    $stream.Write($payload, 0, $payload.Length)
    $buffer = New-Object byte[] 64
    $read = $stream.Read($buffer, 0, $buffer.Length)
    if ($read -le 0) {
      return $false
    }
    $line = [System.Text.Encoding]::ASCII.GetString($buffer, 0, $read)
    return $line -match "^HTTP/1\.[01] [23]"
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Open-Desk {
  Start-Process $url
}

function Show-Notice([string]$Text) {
  try {
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName System.Windows.Forms
    $icon = New-Object System.Windows.Forms.NotifyIcon
    $icon.Icon = [System.Drawing.SystemIcons]::Information
    $icon.Visible = $true
    $icon.BalloonTipTitle = "Customer notes"
    $icon.BalloonTipText = $Text
    $icon.ShowBalloonTip(2500)
    Start-Sleep -Milliseconds 400
    $icon.Dispose()
  } catch {
    Write-Log "notice failed: $($_.Exception.Message)"
  }
}

function Stop-StaleServer {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and (
      ($_.Name -eq "node.exe" -and $_.CommandLine -like "*next*" -and $_.CommandLine -like "*$port*") -or
      ($_.CommandLine -like "*run-server.cmd*") -or
      ($_.CommandLine -like "*npm-install.cmd*")
    )
  } | ForEach-Object {
    Write-Log "stopping stale $($_.Name) $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 600
}

function Test-NextInstall {
  $hook = Join-Path $repo "node_modules\next\dist\server\require-hook.js"
  $shim = Join-Path $repo "node_modules\.bin\next.cmd"
  return (Test-Path $hook) -and (Test-Path $shim) -and ((Get-Item $hook).Length -gt 0)
}

function Invoke-NpmInstall([string]$NodeExe) {
  $npm = Join-Path (Split-Path $NodeExe -Parent) "npm.cmd"
  if (-not (Test-Path $npm)) {
    Show-Error "npm was not found next to $NodeExe."
    exit 1
  }
  Show-Notice "Repairing Customer notes. The first repair can take a few minutes."
  Write-Log "npm install"
  $installLog = Join-Path $data "install.log"
  $installCmd = Join-Path $data "npm-install.cmd"
  @"
@echo off
cd /d "$repo"
"$npm" install > "$installLog" 2>&1
exit /b %ERRORLEVEL%
"@ | Set-Content -Path $installCmd -Encoding ASCII
  $installInfo = New-Object System.Diagnostics.ProcessStartInfo
  $installInfo.FileName = Join-Path $env:SystemRoot "System32\cmd.exe"
  $installInfo.Arguments = "/c `"$installCmd`""
  $installInfo.WorkingDirectory = $repo
  $installInfo.UseShellExecute = $false
  $installInfo.CreateNoWindow = $true
  $install = [System.Diagnostics.Process]::Start($installInfo)
  $install.WaitForExit()
  if ($install.ExitCode -ne 0) {
    Show-Error "npm install failed. See $installLog"
    exit 1
  }
}

function Find-NodeExe {
  if ($nodeDir) {
    $candidate = Join-Path $nodeDir "node.exe"
    if (Test-Path $candidate) {
      return $candidate
    }
  }
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }
  return $null
}

Write-Log "launched"
Show-Notice "Starting Customer notes."

if (Test-PageReady) {
  Show-Notice "Opening the sheet."
  Open-Desk
  exit 0
}

$node = Find-NodeExe
if (-not $node) {
  Show-Error "Node.js is not installed. Install Node.js 20 or newer from https://nodejs.org, then press the shortcut again."
  exit 1
}

if ((Test-Path $lock) -and (((Get-Date) - (Get-Item $lock).LastWriteTime).TotalMinutes -ge 3)) {
  Remove-Item $lock -Force -ErrorAction SilentlyContinue
}

$lockStream = $null
$weStarted = $false
try {
  $lockStream = [System.IO.File]::Open($lock, "CreateNew", "Write", "None")
  $weStarted = $true
} catch {
  $weStarted = $false
}

try {
  if ($weStarted) {
    if (-not (Test-NextInstall)) {
      $nextDir = Join-Path $repo "node_modules\next"
      if (Test-Path $nextDir) {
        Write-Log "removing incomplete next install"
        Remove-Item -LiteralPath $nextDir -Recurse -Force -ErrorAction SilentlyContinue
      }
      Invoke-NpmInstall $node
      if (-not (Test-NextInstall)) {
        Show-Error "Next.js is still missing pieces after npm install. See $(Join-Path $data 'install.log')"
        exit 1
      }
    }

    Stop-StaleServer

    $runner = Join-Path $data "run-server.cmd"
    $nextCmd = Join-Path $repo "node_modules\.bin\next.cmd"
    # CI=1 stops Next from waiting on a keyboard prompt. --webpack avoids the
    # Turbopack file watcher, which stalls on OneDrive. The window stays hidden.
    @"
@echo off
cd /d "$repo"
set CI=1
set NEXT_TELEMETRY_DISABLED=1
set WATCHPACK_POLLING=true
echo ---- %DATE% %TIME% ---->> "$serverLog"
call "$nextCmd" dev --webpack -H 127.0.0.1 -p $port >> "$serverLog" 2>&1
"@ | Set-Content -Path $runner -Encoding ASCII

    Write-Log "next dev --webpack -H 127.0.0.1 -p $port"
    $serverInfo = New-Object System.Diagnostics.ProcessStartInfo
    $serverInfo.FileName = Join-Path $env:SystemRoot "System32\cmd.exe"
    $serverInfo.Arguments = "/c `"$runner`""
    $serverInfo.WorkingDirectory = $repo
    $serverInfo.UseShellExecute = $false
    $serverInfo.CreateNoWindow = $true
    $serverProc = [System.Diagnostics.Process]::Start($serverInfo)
  }

  $deadline = (Get-Date).AddMinutes(4)
  while ((Get-Date) -lt $deadline) {
    if (Test-PageReady) {
      Show-Notice "Opening the sheet."
      Open-Desk
      exit 0
    }
    if ($serverProc -and $serverProc.HasExited) {
      break
    }
    Start-Sleep -Milliseconds 500
  }

  $tail = Get-ServerLogTail
  Show-Error "Customer notes did not answer at $url.`r`n`r`n$tail"
  exit 1
} finally {
  if ($lockStream) {
    $lockStream.Close()
  }
  if ($weStarted) {
    Remove-Item $lock -Force -ErrorAction SilentlyContinue
  }
}
