# Start Customer notes and open the sheet.
# If the server is already listening, this only opens the browser.
$ErrorActionPreference = "Stop"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$port = 43123
$url = "http://127.0.0.1:$port"
$data = Join-Path $repo ".data"
$log = Join-Path $data "launcher.log"
$lock = Join-Path $data "launcher.lock"

New-Item -ItemType Directory -Force -Path $data | Out-Null

function Add-NodeToPath {
  $candidates = @(
    (Join-Path $env:ProgramFiles "nodejs"),
    (Join-Path ${env:ProgramFiles(x86)} "nodejs"),
    (Join-Path $env:LOCALAPPDATA "Programs\nodejs")
  )
  foreach ($dir in $candidates) {
    if ($dir -and (Test-Path (Join-Path $dir "npm.cmd"))) {
      $env:Path = "$dir;$env:Path"
      return
    }
  }
}

Add-NodeToPath

function Write-Log([string]$Message) {
  $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
  Add-Content -Path $log -Value $line
}

function Show-Error([string]$Message) {
  Write-Log "ERROR $Message"
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Message, "Customer notes") | Out-Null
}

function Test-Listening {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect("127.0.0.1", $port, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(300)) {
      return $false
    }
    $client.EndConnect($wait)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Open-Desk {
  Start-Process $url
}

function Show-Opening {
  try {
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName System.Windows.Forms
    $icon = New-Object System.Windows.Forms.NotifyIcon
    $icon.Icon = [System.Drawing.SystemIcons]::Information
    $icon.Visible = $true
    $icon.BalloonTipTitle = "Customer notes"
    $icon.BalloonTipText = "Opening the sheet."
    $icon.ShowBalloonTip(2500)
    Start-Sleep -Milliseconds 400
    $icon.Dispose()
  } catch {
    Write-Log "notice failed: $($_.Exception.Message)"
  }
}

Write-Log "launched"
Show-Opening

if (Test-Listening) {
  Open-Desk
  exit 0
}

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
  Show-Error "Node.js is not on PATH. Install Node.js 20 or newer, then press the shortcut again."
  exit 1
}

$cmd = Join-Path $env:SystemRoot "System32\cmd.exe"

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
    if (-not (Test-Path (Join-Path $repo "node_modules"))) {
      Write-Log "npm install"
      $install = Start-Process -FilePath $cmd -ArgumentList "/c","npm install" -WorkingDirectory $repo -WindowStyle Minimized -PassThru -Wait
      if ($install.ExitCode -ne 0) {
        Show-Error "npm install failed. The minimized window has the output."
        exit 1
      }
    }

    if (-not (Test-Path (Join-Path $repo ".env.local"))) {
      Write-Log "missing .env.local"
    }

    Write-Log "npm run dev"
    Start-Process -FilePath $cmd -ArgumentList "/c","npm run dev" -WorkingDirectory $repo -WindowStyle Minimized | Out-Null
  }

  $deadline = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $deadline) {
    if (Test-Listening) {
      Open-Desk
      exit 0
    }
    Start-Sleep -Milliseconds 400
  }

  Show-Error "Customer notes did not start on port $port. Look for the minimized window, or see $log."
  exit 1
} finally {
  if ($lockStream) {
    $lockStream.Close()
  }
  if ($weStarted) {
    Remove-Item $lock -Force -ErrorAction SilentlyContinue
  }
}
