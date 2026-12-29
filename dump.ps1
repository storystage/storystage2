$ErrorActionPreference = 'Stop'
$dialog = Start-Process powershell -PassThru -ArgumentList '-NoProfile','-STA','-Command',"Add-Type -AssemblyName System.Windows.Forms; `$d = New-Object Windows.Forms.SaveFileDialog; `$d.Filter='Film|*.mp4'; `$d.FileName='Our film.mp4'; `$r = `$d.ShowDialog(); Set-Content D:\out.txt (`$r.ToString() + ' ' + `$d.FileName)"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [Windows.Automation.AutomationElement]
$T = [Windows.Automation.TreeScope]
$mine = New-Object Windows.Automation.PropertyCondition($A::ProcessIdProperty, $dialog.Id)
Start-Sleep 12
foreach ($w in $A::RootElement.FindAll($T::Children, $mine)) {
  "WINDOW $($w.Current.ClassName) '$($w.Current.Name)'"
  $true_ = [Windows.Automation.Condition]::TrueCondition
  foreach ($e in $w.FindAll($T::Descendants, $true_)) { $c = $e.Current; "  id='$($c.AutomationId)' class='$($c.ClassName)' type=$($c.ControlType.ProgrammaticName) name='$($c.Name)' hwnd=$($c.NativeWindowHandle)" }
}
