
New-Item -ItemType Directory D:\films | Out-Null
Set-Content 'D:\films\Old film.mp4' old
function Try-One($as, $replace) {
  Remove-Item D:\out.txt -ErrorAction SilentlyContinue
  $d = Start-Process powershell -PassThru -ArgumentList '-NoProfile','-STA','-Command',"Add-Type -AssemblyName System.Windows.Forms; `$d = New-Object Windows.Forms.SaveFileDialog; `$d.Filter='Film|*.mp4'; `$d.FileName='Our film.mp4'; `$r = `$d.ShowDialog(); Set-Content D:\out.txt (`$r.ToString() + ' ' + `$d.FileName)"
  $env:APP_PID = $d.Id; $env:SAVE_AS = $as; $env:REPLACE = $replace
  powershell -NoProfile -File ./work.ps1
  "code $LASTEXITCODE"
  if (-not $d.WaitForExit(15000)) {
    'STILL OPEN'
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $A = [Windows.Automation.AutomationElement]; $T = [Windows.Automation.TreeScope]
    $c = New-Object Windows.Automation.PropertyCondition($A::ProcessIdProperty, $d.Id)
    foreach ($w in $A::RootElement.FindAll($T::Children, $c)) { "WINDOW $($w.Current.ClassName) '$($w.Current.Name)'"; foreach ($e in $w.FindAll($T::Descendants, [Windows.Automation.Condition]::TrueCondition)) { $x = $e.Current; if ($x.ClassName -match 'Button|#32770|Edit|Static') { "  id='$($x.AutomationId)' class='$($x.ClassName)' type=$($x.ControlType.ProgrammaticName) name='$($x.Name)' hwnd=$($x.NativeWindowHandle)" } } }
    $d.Kill()
  }
  "RESULT $(Get-Content D:\out.txt -ErrorAction SilentlyContinue)"
}
Try-One '' ''
Try-One 'D:\films\Zoe new.mp4' ''
Try-One 'D:\films\Old film.mp4' 'yes'
