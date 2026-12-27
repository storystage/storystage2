# Removes the app as a person does, with the remover's own windows, and writes what they saw as
# JSON. With -Open, it says "asked" when the remover finds the app open, and presses OK once it
# reads a line. Plain letters only here: Windows PowerShell reads this file in its own code page.
param([string]$Remover, [string]$Picture, [switch]$Tick, [switch]$Open)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Win {
  delegate bool Each(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr window, Each each, IntPtr nothing);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr size, StringBuilder text);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);

  public static List<IntPtr> All() {
    var found = new List<IntPtr>();
    EnumWindows((w, n) => { found.Add(w); return true; }, IntPtr.Zero);
    return found;
  }
  public static List<IntPtr> Inside(IntPtr window) {
    var found = new List<IntPtr>();
    EnumChildWindows(window, (w, n) => { found.Add(w); return true; }, IntPtr.Zero);
    return found;
  }
  public static string Class(IntPtr w) { var s = new StringBuilder(256); GetClassName(w, s, 256); return s.ToString(); }
  public static string Text(IntPtr w) { var s = new StringBuilder(4096); SendMessage(w, 0x000D, (IntPtr)4096, s); return s.ToString(); }
  public static int Id(IntPtr w) { return GetDlgCtrlID(w) & 0xFFFF; }
  public static bool Enabled(IntPtr w) { return IsWindowEnabled(w); }
  public static bool IsTickBox(IntPtr w) { return Class(w) == "Button" && (GetWindowLong(w, -16) & 0xF) == 3; }
  public static bool Ticked(IntPtr w) { return SendMessage(w, 0x00F0, IntPtr.Zero, IntPtr.Zero) == (IntPtr)1; }
  public static void Press(IntPtr w) { PostMessage(w, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
}
'@

$title = 'StoryStage 2 Uninstall'

function Save-Picture($path) {
  Start-Sleep 1
  $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = [System.Drawing.Bitmap]::new($screen.Width, $screen.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($image)
  $graphics.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
  $image.Save($path)
}

# Everything inside the remover's windows. NSIS ends their titles with a space.
function Get-Ours {
  foreach ($window in [Win]::All()) {
    if ([Win]::Class($window) -eq '#32770' -and [Win]::Text($window).Trim() -eq $title) {
      [Win]::Inside($window)
    }
  }
}

function Wait-For($what, [scriptblock]$is, $seconds = 90) {
  $until = [DateTime]::UtcNow.AddSeconds($seconds)
  while ([DateTime]::UtcNow -lt $until) {
    $found = Get-Ours | Where-Object $is | Select-Object -First 1
    if ($found) { return $found }
    Start-Sleep -Milliseconds 250
  }
  Save-Picture $Picture
  $seen = Get-Ours | ForEach-Object { "$([Win]::Class($_)) $([Win]::Id($_)) '$([Win]::Text($_))'" }
  throw "Never saw $what. Seen: $($seen -join '; ')"
}

function Find-Button($name, $seconds = 90) {
  Wait-For "the button $name" {
    [Win]::Class($_) -eq 'Button' -and [Win]::Enabled($_) -and [Win]::Text($_).Replace('&', '') -eq $name
  } $seconds
}

Start-Process -FilePath $Remover
$box = Wait-For 'the tick box' { [Win]::IsTickBox($_) }
$words = [Win]::Text($box)
$before = [Win]::Ticked($box)
if ($Tick) {
  [Win]::Press($box)
  Start-Sleep 1
  if (-not [Win]::Ticked($box)) { throw 'The box was not ticked.' }
}
Save-Picture $Picture
[Win]::Press((Find-Button 'Uninstall'))
$asked = $null
if ($Open) {
  $ok = Find-Button 'OK'
  $asked = [Win]::Text((Wait-For 'the message' { [Win]::Class($_) -eq 'Static' -and [Win]::Id($_) -eq 0xFFFF }))
  Save-Picture $Picture.Replace('.png', '-open.png')
  [Console]::Out.WriteLine('asked')
  [Console]::In.ReadLine() | Out-Null
  [Win]::Press($ok)
}
[Win]::Press((Find-Button 'Close'))
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@{ words = $words; before = $before; asked = $asked } | ConvertTo-Json -Compress
