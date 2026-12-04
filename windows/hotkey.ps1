# Registers Ctrl+Shift+Q (or -Hotkey) and starts Customer notes when it is pressed.
# A Start menu shortcut key did not fire. This listens the way a global Windows hotkey does,
# and leaves Ctrl+Shift+A for Electronics Engineering Assistant.
param(
  [string]$Hotkey = "CTRL+SHIFT+Q"
)

$ErrorActionPreference = "Stop"

function Get-HotkeySpec([string]$Text) {
  $mods = [uint32]0
  $vk = [uint32]0
  foreach ($part in ($Text -split "\+" | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
    switch ($part.ToUpperInvariant()) {
      "CTRL" { $mods = $mods -bor 2 }
      "CONTROL" { $mods = $mods -bor 2 }
      "SHIFT" { $mods = $mods -bor 4 }
      "ALT" { $mods = $mods -bor 1 }
      default {
        if ($part.Length -ne 1 -or $part.ToUpperInvariant()[0] -lt 65 -or $part.ToUpperInvariant()[0] -gt 90) {
          throw "Use a hotkey like CTRL+SHIFT+Q. Got '$Text'."
        }
        $vk = [uint32][char]$part.ToUpperInvariant()
      }
    }
  }
  if ($mods -eq 0 -or $vk -eq 0) {
    throw "Hotkey '$Text' needs Ctrl or Alt, plus a letter."
  }
  return @{ Mods = $mods; Vk = $vk; Label = $Text.ToUpperInvariant() }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$dataDir = Join-Path $repoRoot ".data"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

if (-not ("CustomerNotesHotkeyForm" -as [type])) {
  try {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public class CustomerNotesHotkeyForm : Form {
  [DllImport("user32.dll", SetLastError = true)]
  static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

  [DllImport("user32.dll")]
  static extern bool UnregisterHotKey(IntPtr hWnd, int id);

  const int Id = 1;
  const int WM_HOTKEY = 0x0312;
  const uint MOD_NOREPEAT = 0x4000;
  readonly uint mods;
  readonly uint vk;
  readonly string statusFile;
  readonly string powershell;
  readonly string launcher;
  readonly string repo;
  int lastTick;
  public bool Registered;

  public CustomerNotesHotkeyForm(int mods, int vk, string statusFile, string powershell, string launcher, string repo) {
    this.mods = (uint)mods;
    this.vk = (uint)vk;
    this.statusFile = statusFile;
    this.powershell = powershell;
    this.launcher = launcher;
    this.repo = repo;
    ShowInTaskbar = false;
    FormBorderStyle = FormBorderStyle.FixedToolWindow;
  }

  protected override CreateParams CreateParams {
    get {
      CreateParams parameters = base.CreateParams;
      parameters.ExStyle |= 0x80;
      return parameters;
    }
  }

  protected override void SetVisibleCore(bool value) {
    if (!IsHandleCreated) CreateHandle();
    base.SetVisibleCore(false);
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    Registered = RegisterHotKey(Handle, Id, mods | MOD_NOREPEAT, vk);
    if (!Registered) Registered = RegisterHotKey(Handle, Id, mods, vk);
    try {
      File.WriteAllText(statusFile, Registered ? "ok" : "busy");
    } catch {
    }
    if (!Registered) BeginInvoke(new Action(Close));
  }

  protected override void OnFormClosed(FormClosedEventArgs e) {
    if (Registered) UnregisterHotKey(Handle, Id);
    base.OnFormClosed(e);
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == WM_HOTKEY) {
      int now = Environment.TickCount;
      if (unchecked(now - lastTick) > 800) {
        lastTick = now;
        Launch();
      }
    }
    base.WndProc(ref m);
  }

  void Launch() {
    try {
      ProcessStartInfo info = new ProcessStartInfo();
      info.FileName = powershell;
      info.Arguments = "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + launcher + "\"";
      info.WorkingDirectory = repo;
      info.UseShellExecute = false;
      info.CreateNoWindow = true;
      Process.Start(info);
    } catch {
    }
  }
}
"@
  } catch {
    $_ | Out-String | Add-Content -Path (Join-Path $dataDir "hotkey.log")
    Set-Content -Path (Join-Path $dataDir "hotkey.status") -Value "error"
    if ($MyInvocation.InvocationName -ne ".") { exit 1 }
    throw
  }
}

if ($MyInvocation.InvocationName -eq ".") {
  return
}

$spec = Get-HotkeySpec $Hotkey
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$data = Join-Path $repo ".data"
New-Item -ItemType Directory -Force -Path $data | Out-Null
$statusFile = Join-Path $data "hotkey.status"
$log = Join-Path $data "hotkey.log"
$launcher = Join-Path $PSScriptRoot "start-customer-notes.ps1"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"

$mutex = New-Object System.Threading.Mutex($false, "Local\WalkerCustomerNotesHotkey")
if (-not $mutex.WaitOne(0)) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') already running" | Add-Content -Path $log
  Set-Content -Path $statusFile -Value "ok"
  exit 0
}

try {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') listening for $($spec.Label)" | Add-Content -Path $log
  $form = New-Object CustomerNotesHotkeyForm -ArgumentList ([int]$spec.Mods), ([int]$spec.Vk), $statusFile, $powershell, $launcher, $repo
  [System.Windows.Forms.Application]::Run($form)
  if (-not $form.Registered) {
    "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $($spec.Label) is already registered" | Add-Content -Path $log
    exit 2
  }
} catch {
  $_ | Out-String | Add-Content -Path $log
  Set-Content -Path $statusFile -Value "error"
  exit 1
}
