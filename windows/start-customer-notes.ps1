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
  try {
    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.Method = "GET"
    $request.Timeout = 8000
    $request.ReadWriteTimeout = 8000
    $request.AllowAutoRedirect = $true
    $request.UserAgent = "CustomerNotesLauncher"
    $response = $request.GetResponse()
    try {
      $code = [int]$response.StatusCode
      return ($code -ge 200 -and $code -lt 500)
    } finally {
      $response.Close()
    }
  } catch [System.Net.WebException] {
    $http = $_.Exception.Response
    if ($http -is [System.Net.HttpWebResponse]) {
      try {
        $code = [int]$http.StatusCode
        return ($code -ge 200 -and $code -lt 500)
      } finally {
        $http.Close()
      }
    }
    return $false
  } catch {
    return $false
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
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and $_.CommandLine -like "*next*" -and $_.CommandLine -like "*$port*"
  } | ForEach-Object {
    Write-Log "stopping stale node $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 600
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

if (Test-PageReady) {
  Show-Notice "Opening the sheet."
  Open-Desk
  exit 0
}

Show-Notice "Starting Customer notes."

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
    if (-not (Test-Path (Join-Path $repo "node_modules\next"))) {
      Write-Log "npm install"
      $npm = Join-Path (Split-Path $node -Parent) "npm.cmd"
      if (-not (Test-Path $npm)) {
        Show-Error "npm was not found next to $node."
        exit 1
      }
      $installLog = Join-Path $data "install.log"
      $installCmd = Join-Path $data "npm-install.cmd"
      @"
@echo off
cd /d "$repo"
"$npm" install > "$installLog" 2>&1
exit /b %ERRORLEVEL%
"@ | Set-Content -Path $installCmd -Encoding ASCII
      $install = Start-Process -FilePath $installCmd -WorkingDirectory $repo -WindowStyle Minimized -PassThru -Wait
      if ($install.ExitCode -ne 0) {
        Show-Error "npm install failed. See $installLog"
        exit 1
      }
    }

    Stop-StaleServer

    $runner = Join-Path $data "run-server.cmd"
    $nextBin = Join-Path $repo "node_modules\next\dist\bin\next"
    @"
@echo off
cd /d "$repo"
echo ---- %DATE% %TIME% ---->> "$serverLog"
"$node" "$nextBin" dev -H 127.0.0.1 -p $port >> "$serverLog" 2>&1
"@ | Set-Content -Path $runner -Encoding ASCII

    Write-Log "next dev -H 127.0.0.1 -p $port"
    Start-Process -FilePath $runner -WorkingDirectory $repo -WindowStyle Minimized | Out-Null
  }

  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    if (Test-PageReady) {
      Show-Notice "Opening the sheet."
      Open-Desk
      exit 0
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
