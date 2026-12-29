  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type -Namespace Win -Name Message -MemberDefinition '
    [DllImport("user32.dll")]
    public static extern bool PostMessageW(IntPtr window, uint message, IntPtr w, IntPtr l);'
  $A = [Windows.Automation.AutomationElement]
  $children = [Windows.Automation.TreeScope]::Children
  $all = [Windows.Automation.TreeScope]::Descendants
  function Is($what, $value) { New-Object Windows.Automation.PropertyCondition($what, $value) }
  function Until-There($what, $look) {
    for ($n = 0; $n -lt 160; $n++) {
      $found = & $look
      if ($found) { return $found }
      Start-Sleep -Milliseconds 250
    }
    throw "There's no $what"
  }
  $mine = Is $A::ProcessIdProperty ([int]$env:APP_PID)
  # Beside the app's own window or inside it: Windows lists it either way.
  function Windows-Of-Mine {
    foreach ($window in $A::RootElement.FindAll($children, $mine)) {
      if ($window.Current.ClassName -eq '#32770') { $window }
      $window.FindAll($all, (Is $A::ClassNameProperty '#32770'))
    }
  }
  # Its own buttons and box are plain windows, by their number and kind.
  function Part($id, $class) {
    $is = New-Object Windows.Automation.AndCondition((Is $A::AutomationIdProperty $id), (Is $A::ClassNameProperty $class))
    Until-There "$class $id in the Save window" {
      Windows-Of-Mine | ForEach-Object { $_.FindFirst($all, $is) } | Select-Object -First 1
    }
  }
  function Tell($part, $message, $w = 0, $l = 0) {
    [void][Win.Message]::PostMessageW([IntPtr]$part.Current.NativeWindowHandle, $message, [IntPtr]$w, [IntPtr]$l)
  }
  function Press($part) { Tell $part 0xF5 } # BM_CLICK
  if (-not $env:SAVE_AS) {
    Press (Part '2' 'Button')
    exit
  }
  $name = Part '1001' 'Edit'
  [Console]::Out.WriteLine("suggested: " + $name.Current.Name)
  # Typed a letter at a time over what's there: the window doesn't notice a name that's only set.
  Tell $name 0xB1 0 (-1) # EM_SETSEL
  foreach ($letter in $env:SAVE_AS.ToCharArray()) { Tell $name 0x102 ([int]$letter) } # WM_CHAR
  Press (Part '1' 'Button')
  if ($env:REPLACE) {
    $yes = Until-There 'question about replacing' {
      Windows-Of-Mine | ForEach-Object { $_.FindFirst($all, (Is $A::AutomationIdProperty 'CommandButton_6')) } | Select-Object -First 1
    }
    if ($yes.Current.NativeWindowHandle) { Press $yes }
    else { $yes.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
  }
