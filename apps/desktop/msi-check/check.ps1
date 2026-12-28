# Where the .msi goes (WP15.13; spec 05, section 6.7). It installs and removes StoryStage, so it runs
# only on GitHub's computers. -From is the public version that is there first; the new .msi is a
# small copy of the app, built twice (0.1.4 and 0.1.5) from this branch's template.
param([string]$From, [string]$How, [string]$New)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This installs and removes StoryStage: only on GitHub' }

$sums = @{
  '0.1.1.msi' = '5386be02ff4556d71622fd68712a33bfe6f04f59fb0a2e7721b7953b52a1e630'
  '0.1.1.exe' = 'da9c7254aff8c351f10b50ad638c8afa99de19b688301e03343070c7fdb56a70'
  '0.1.2.msi' = 'd65733e5c9ba96fe4019228149eb154bdbec29a3a01c499314cd9066dd46d5a8'
  '0.1.2.exe' = 'e1a79e67eeb27c2b61a5863408eb7a7bd7554cbd01efaed1801bd70d788b5ee1'
}
$usual = 'C:\Program Files\StoryStage 2'
$chosen = 'C:\School apps\StoryStage'
$picked = 'C:\Another place\StoryStage'
$note = 'Software\storystage\StoryStage 2'
$films = "$env:LOCALAPPDATA\org.storystage.storystage2"

function Get-Public([string]$version, [string]$kind) {
  $to = "$env:RUNNER_TEMP\public\$version"
  $pattern = if ($kind -eq 'msi') { '*.msi' } else { '*-setup.exe' }
  if (!(Test-Path "$to\$pattern")) { gh release download "v$version" -p $pattern -D $to | Out-Null }
  $file = (Get-ChildItem "$to\$pattern").FullName
  if ((Get-FileHash $file).Hash -ne $sums["$version.$kind"]) { throw "Not the public $version $kind" }
  $file
}
function Get-New([string]$version) { (Get-ChildItem "$New\*_${version}_*.msi").FullName }
function Get-Listed([string]$hive) {
  @(Get-ItemProperty "${hive}:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
      Where-Object DisplayName -Like 'StoryStage*')
}
function Get-Note([string]$hive) {
  (Get-ItemProperty "${hive}:\$note" -ErrorAction SilentlyContinue).InstallDir
}
function Get-Apps {
  @(@($usual, $chosen, $picked, "$env:LOCALAPPDATA\StoryStage 2") | Where-Object { Test-Path "$_\storystage-desktop.exe" })
}
function Show-State([string]$when) {
  Write-Output "RESULT $when | for everyone: $((Get-Listed HKLM).DisplayVersion) | their own: $((Get-Listed HKCU).DisplayVersion) | app in: $((Get-Apps) -join ', ') | written down for everyone: $(Get-Note HKLM) | for one: $(Get-Note HKCU)"
}
function Install-Own([string]$version) {
  $code = (Start-Process (Get-Public $version exe) -ArgumentList '/S' -Wait -PassThru).ExitCode
  if ($code) { throw "The setup .exe said $code" }
}
function Remove-Own {
  Start-Process ((Get-Listed HKCU)[0].UninstallString.Trim('"')) -ArgumentList '/S' -Wait
  $until = (Get-Date).AddMinutes(3)
  while ((Get-Listed HKCU).Count -and (Get-Date) -lt $until) { Start-Sleep 1 }
  if ((Get-Listed HKCU).Count) { throw 'Their own copy is still there' }
  Start-Sleep 10
}
function Install-Msi([string]$msi, [string]$folder = '', [switch]$BySystem) {
  $log = "$env:RUNNER_TEMP\logs\$([guid]::NewGuid()).log"
  New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
  $say = "/i `"$msi`" /qn /norestart /l*v `"$log`""
  if ($folder) { $say += " INSTALLDIR=`"$folder`"" }
  if ($BySystem) {
    # As a management tool does: the system's own account, which has no note of the person's.
    $do = New-ScheduledTaskAction -Execute msiexec.exe -Argument $say
    Register-ScheduledTask -TaskName school -Action $do -User 'NT AUTHORITY\SYSTEM' -RunLevel Highest -Force | Out-Null
    Start-ScheduledTask school
    $until = (Get-Date).AddMinutes(10)
    do { Start-Sleep 3 } while ((Get-ScheduledTask school).State -eq 'Running' -and (Get-Date) -lt $until)
    $code = (Get-ScheduledTaskInfo school).LastTaskResult
  } else { $code = (Start-Process msiexec -ArgumentList $say -Wait -PassThru).ExitCode }
  if ($code) { throw "msiexec said $code" }
}
function Install-InWindow([string]$msi, [string]$folder) {
  # As a person does it, in the installer's own window: Next, a folder typed in, Next, Install, Finish.
  $logs = New-Item -ItemType Directory -Force "$env:RUNNER_TEMP\logs"
  $p = Start-Process msiexec -ArgumentList "/i `"$msi`" /norestart /l*v `"$logs\window.log`"" -PassThru
  # Windows calls the installer's own buttons and text box panes, and names the box by what's in it.
  $n = 0
  foreach ($step in @(
      @('^&?Next', 'click', 'Button|Pane', 180, ''), @('^[A-Z]:\\', 'type', 'Edit|Document|Pane', 60, $folder),
      @('^&?Next', 'click', 'Button|Pane', 60, ''), @('^&?Install$', 'click', 'Button|Pane', 60, ''),
      @('^&?Finish', 'click', 'Button|Pane', 600, ''))) {
    $n++
    $say = @('-App', $p.Id, '-Name', $step[0], '-Do', $step[1], '-Kind', $step[2], '-Within', $step[3], '-Picture', "$logs\$n.png")
    if ($step[4]) { $say += @('-Text', $step[4]) }
    $said = powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'window.ps1') @say
    if ($LASTEXITCODE) { throw "The installer's window, step ${n}: $said" }
    Start-Sleep 2
  }
  if (!$p.WaitForExit(60000)) { throw 'The installer did not close' }
  # Its last page opens the app, as its box is ticked.
  Start-Sleep 5
  Get-Process storystage-desktop -ErrorAction SilentlyContinue | Stop-Process
}
function Install-AsOrdinary([string]$msi, [string]$folder) {
  # Without an administrator's rights, where the school's policy lets anyone's .msi install.
  $here = New-Item -ItemType Directory -Force 'C:\Users\Public\msi-check'
  $file = Join-Path $here (Split-Path $msi -Leaf); Copy-Item $msi $file
  $log = Join-Path $here "$([guid]::NewGuid()).log"; $cmd = Join-Path $here 'install.cmd'
  Set-Content $cmd "@msiexec /i `"$file`" /qn /norestart /l*v `"$log`" INSTALLDIR=`"$folder`"" -Encoding ascii
  runas /machine:amd64 /trustlevel:0x20000 "cmd /c $cmd" | Out-Null
  $until = (Get-Date).AddMinutes(10)
  do {
    Start-Sleep 3
    $end = if (Test-Path $log) { Select-String -Path $log -Pattern 'MainEngineThread is returning (\d+)' | Select-Object -Last 1 }
  } until ($end -or (Get-Date) -gt $until)
  New-Item -ItemType Directory -Force "$env:RUNNER_TEMP\logs" | Out-Null
  if (Test-Path $log) { Copy-Item $log "$env:RUNNER_TEMP\logs" }
  $code = if ($end) { $end.Matches[0].Groups[1].Value } else { 'nothing' }
  if ($code -ne '0') { throw "msiexec said $code to an ordinary user" }
  Select-String -Path $log -Pattern 'disallowed property|Privileged = |AdminUser = ' | ForEach-Object { "RESULT log: $($_.Line.Trim())" } | Select-Object -Unique
}
function Get-Secure([string]$msi) {
  $installer = New-Object -ComObject WindowsInstaller.Installer
  $view = $installer.OpenDatabase($msi, 0).OpenView("SELECT ``Value`` FROM ``Property`` WHERE ``Property`` = 'SecureCustomProperties'")
  $view.Execute() | Out-Null
  $view.Fetch().StringData(1) -split ';'
}
function Assert-School([string]$version, [string]$folder) {
  $listed = Get-Listed HKLM
  if ($listed.Count -ne 1 -or $listed[0].DisplayVersion -ne $version) { throw "Windows lists: $($listed.DisplayVersion)" }
  if (!(Test-Path "$folder\storystage-desktop.exe")) { throw "The school's copy isn't in $folder" }
  if ("$(Get-Note HKLM)".TrimEnd('\') -ne $folder) { throw "Written down for everyone: $(Get-Note HKLM)" }
  $open = (Get-Acl $folder).Access | Where-Object { "$($_.IdentityReference)" -match '\\Users$|Everyone' }
  if ($folder -eq $usual -and !$open) { throw 'Other people may not open it' }
}
function Get-Kept {
  Get-ChildItem "$films\classes" -Recurse -File | Get-FileHash | ForEach-Object { "$($_.Path) $($_.Hash)" }
}
function Test-Films([string]$app, [string]$when) {
  $window = Join-Path $PSScriptRoot 'window.ps1'
  $p = Start-Process "$app\storystage-desktop.exe" -PassThru
  try {
    foreach ($step in @(@('Splashdown', 'click', 120), @('^Film: Splashdown', 'find', 60))) {
      powershell -NoProfile -ExecutionPolicy Bypass -File $window -App $p.Id -Name $step[0] -Do $step[1] -Within $step[2] | Out-Null
      if ($LASTEXITCODE) { throw "${when}: the film did not open from $app" }
    }
    Write-Output "RESULT ${when}: a film opens from $app"
  } finally { Stop-Process $p.Id -ErrorAction SilentlyContinue; Start-Sleep 3 }
}

# A person's own copy, with films in it, in every way that starts with one.
$own = "$env:LOCALAPPDATA\StoryStage 2"
$startsWithOwn = $How -notlike 'update*'
New-Item -ItemType Directory -Force "$films\classes\pupils\device" | Out-Null
Copy-Item -Recurse "$PSScriptRoot\..\..\studio\e2e\made-in-0.1.1\*" "$films\classes\pupils\device"
$before = Get-Kept
if ($startsWithOwn) { Install-Own $From; if (!(Test-Path "$own\storystage-desktop.exe")) { throw 'No copy of their own' } }
$old = if ($How -like 'first*') { $null } else { Get-Public $From msi }
$new4 = Get-New 0.1.4
$new5 = Get-New 0.1.5
if ('INSTALLDIR' -notin (Get-Secure $new4)) { throw 'Windows Installer may drop the folder someone picks' }
Show-State 'Before'

switch ($How) {
  # The .msi for the first time, where a person has, or had, their own copy.
  'first, by hand' { Remove-Own; Install-Msi $new4; Show-State 'After'; Assert-School 0.1.4 $usual }
  'first, by the system' { Remove-Own; Install-Msi $new4 -BySystem; Show-State 'After'; Assert-School 0.1.4 $usual }
  'first, folder named' { Remove-Own; Install-Msi $new4 $chosen; Show-State 'After'; Assert-School 0.1.4 $chosen }
  'first, note removed' {
    Remove-Own; Remove-Item "HKCU:\$note" -Recurse -ErrorAction SilentlyContinue
    Install-Msi $new4; Show-State 'After'; Assert-School 0.1.4 $usual
  }
  { $_ -in 'first, their copy there', 'first, their copy there, by the system' } {
    Install-Msi $new4 -BySystem:($How -like '*system'); Show-State 'After'; Assert-School 0.1.4 $usual
    Test-Films $own 'Beside the school''s'
    Remove-Own; Show-State 'Their own copy removed'; Assert-School 0.1.4 $usual
  }
  # From a public .msi that went where it should.
  'update, by hand, then the system' {
    Install-Msi $old; Install-Msi $new4; Show-State 'By hand'; Assert-School 0.1.4 $usual
    Install-Msi $new5 -BySystem; Show-State 'By the system'; Assert-School 0.1.5 $usual
  }
  'update, the system over by hand' {
    Install-Msi $old; Install-Msi $new4 -BySystem; Show-State 'After'; Assert-School 0.1.4 $usual
  }
  'update, a chosen folder' {
    Install-Msi $old $chosen; Install-Msi $new4; Show-State 'By hand'; Assert-School 0.1.4 $chosen
    Install-Msi $new5 -BySystem; Show-State 'By the system'; Assert-School 0.1.5 $chosen
    if (Test-Path "$usual\storystage-desktop.exe") { throw 'Two copies' }
  }
  'update, a chosen folder, the system over by hand' {
    # The system can't see the folder that 0.1.2 wrote down for whoever installed it.
    Install-Msi $old $chosen; Install-Msi $new4 -BySystem; Show-State 'After'
    if ((Get-Apps).Count -ne 1) { throw 'Not one copy' }
  }
  'update, folder named' {
    Install-Msi $old; Install-Msi $new4 $chosen; Show-State 'Named'; Assert-School 0.1.4 $chosen
    Install-Msi $new5 $usual; Show-State 'Named again'; Assert-School 0.1.5 $usual
  }
  'update, another folder in its window' {
    Install-Msi $old $chosen; Install-Msi $new4; Show-State 'Chosen earlier'; Assert-School 0.1.4 $chosen
    Install-InWindow $new5 $picked; Show-State 'Another picked in the window'; Assert-School 0.1.5 $picked
    if ((Get-Apps) -ne $picked) { throw "Also in: $(Get-Apps)" }
  }
  'update, folder named by an ordinary user' {
    foreach ($hive in 'HKLM', 'HKCU') {
      New-Item -Force "${hive}:\Software\Policies\Microsoft\Windows\Installer" |
        New-ItemProperty -Name AlwaysInstallElevated -Value 1 -PropertyType DWord | Out-Null
    }
    # Windows Server, unlike a school's PC, lets only administrators install unless this is 0.
    New-ItemProperty 'HKLM:\Software\Policies\Microsoft\Windows\Installer' -Name DisableMSI -Value 0 -PropertyType DWord | Out-Null
    # The public one first, only to show what happens without `Secure`: nothing here depends on it.
    Install-AsOrdinary $old $chosen; Show-State 'The public .msi'
    $code = (Start-Process msiexec -ArgumentList "/x `"$old`" /qn /norestart" -Wait -PassThru).ExitCode
    if ($code) { throw "Removing said $code" }
    Install-Msi $new4; Show-State 'In the usual folder'; Assert-School 0.1.4 $usual
    Install-AsOrdinary $new5 $chosen; Show-State 'Another named by an ordinary user'; Assert-School 0.1.5 $chosen
  }
  'shared, the tool misled' {
    # The school put 0.1.1 or 0.1.2 on again with its tool, to mend a shared folder. It went back into
    # the person's folder, and wrote that down for the system's own account. An update must not follow.
    Install-Msi $old; Remove-Own; Install-Msi $old -BySystem; Show-State 'Put on again by the system'
    $misled = 'Registry::HKEY_USERS\S-1-5-18\Software\storystage\StoryStage 2'
    if ("$((Get-ItemProperty $misled).InstallDir)".TrimEnd('\') -ne $own) { throw 'The system was not misled' }
    Install-Msi $new4 -BySystem; Show-State 'After'; Assert-School 0.1.4 $usual
    break
  }
  'shared, the same .msi again' {
    # Updated by hand while they shared, then the person's own copy removed: what puts it right, with
    # no newer .msi to install? Installing the same one again is only reported (D's question).
    Install-Msi $old; Install-Msi $new4; Show-State 'Updated, still shared'
    if ((Get-Apps) -ne $own) { throw 'It should have stayed' }
    Remove-Own; Show-State 'Their own copy removed'
    Install-Msi $new4; Show-State 'The same .msi again'
    $code = (Start-Process msiexec -ArgumentList "/x `"$new4`" /qn /norestart" -Wait -PassThru).ExitCode
    if ($code) { throw "Removing said $code" }
    Show-State 'The .msi removed'
    Install-Msi $new4; Show-State 'The .msi put on again'; Assert-School 0.1.4 $usual
    break
  }
  # Computers where a public .msi already shares the person's own folder.
  { $_ -like 'shared*' } {
    Install-Msi $old; Show-State 'Shared'
    if ("$(Get-Note HKCU)".TrimEnd('\') -ne $own) { throw 'It should have shared the folder' }
    if ($How -like '*copy gone*') { Remove-Own; Show-State 'Their own copy removed' }
    Install-Msi $new4 -BySystem:($How -like '*system'); Show-State 'After'
    if ($How -eq 'shared, their copy there') {
      # By hand, it stays, so that the person's own copy still opens; and once that has gone, it leaves.
      if ((Get-Apps) -ne $own) { throw 'It should have stayed' }
      if (Get-Note HKLM) { throw "Written down for everyone: $(Get-Note HKLM)" }
      Install-Own 0.1.2; Show-State 'Their own copy updated'; Test-Films $own 'After their own update'
      Remove-Own; Show-State 'Their own copy removed'
      Install-Msi $new5; Show-State 'The next .msi'; Assert-School 0.1.5 $usual
    } else {
      Assert-School 0.1.4 $usual
      if ($How -notlike '*copy gone*') {
        # The old .msi takes the files they share as it goes, whatever the new one does.
        if (Test-Path "$own\storystage-desktop.exe") { throw 'Their own copy kept its app: say so in spec 05' }
        Install-Own 0.1.2; Show-State 'Their own copy put back'; Test-Films $own 'After their own setup'
        Assert-School 0.1.4 $usual
      }
    }
  }
  default { throw "No such way: $How" }
}
if (Compare-Object $before (Get-Kept)) { throw 'The films changed' }
Write-Output "RESULT $($before.Count) files of films are as they were"
