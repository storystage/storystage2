# For check.ps1. Uses the app's window, or the installer's, as a person does: finds something by its name, reads it,
# clicks it, or types in it. Windows' accessibility tools find it.
param([int]$App, [string]$Name, [string]$Do = 'find', [string]$Kind = '', [string]$Text = '', [int]$Within = 60, [string]$Picture = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type -Name W -Namespace '' -MemberDefinition '
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);'
[W]::SetProcessDPIAware() | Out-Null
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$A = [System.Windows.Automation.AutomationElement]
$until = (Get-Date).AddSeconds($Within)
$found = $null
do {
  # The installer's window isn't its process's main one, so every window the process has is looked in.
  $mine = New-Object System.Windows.Automation.PropertyCondition $A::ProcessIdProperty, $App
  foreach ($root in $A::RootElement.FindAll('Children', $mine)) {
    if ($found) { break }
    try {
      $h = [IntPtr]$root.Current.NativeWindowHandle
      $all = $root.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)
      if ($Do -eq 'all') {
        if ($all.Count -gt 20) { $all | ForEach-Object { "$($_.Current.ControlType.ProgrammaticName -replace 'ControlType.','') | $($_.Current.Name)" }; $found = $root }
      } else {
        $found = $all | Where-Object { $_.Current.Name -match $Name -and (!$Kind -or $_.Current.ControlType.ProgrammaticName -match $Kind) } | Select-Object -First 1
      }
    } catch { }
  }
  if (!$found) { Start-Sleep -Milliseconds 500 }
} until ($found -or (Get-Date) -gt $until)
if ($Picture) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $p = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($p).CopyFromScreen(0, 0, 0, 0, $p.Size); $p.Save($Picture)
}
if ($Do -eq 'all') { exit 0 }
if (!$found) {
  $seen = $A::RootElement.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "$($_.Current.ProcessId) $($_.Current.ClassName) '$($_.Current.Name)'" }
  Write-Output "NOT THERE, for process $App. In its last window: $(($all | ForEach-Object { "$($_.Current.ControlType.ProgrammaticName) '$($_.Current.Name)'" }) -join ', '). Windows: $($seen -join '; ')"
  exit 3
}
if ($Do -eq 'value') { $found.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value; exit 0 }
if ($Do -eq 'find') { $found.Current.Name; exit 0 }
[W]::SetForegroundWindow($h) | Out-Null
try { $found.GetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 400 } catch { }
$r = $found.Current.BoundingRectangle
[W]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null
Start-Sleep -Milliseconds 150
[W]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [W]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
if ($Do -eq 'type') {
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('^a'); [System.Windows.Forms.SendKeys]::SendWait($Text)
}
$found.Current.Name
