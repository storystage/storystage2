# A trial only: does the remover take everything away after a small update? On GitHub's computers only.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This installs and removes StoryStage: only on GitHub' }
$app = "$env:LOCALAPPDATA\StoryStage 2"; $data = "$env:LOCALAPPDATA\org.storystage.storystage2"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\StoryStage 2'
function Count { if (Test-Path $app) { @(Get-ChildItem $app -Recurse -File).Count } else { 0 } }
function Version { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }
function Put([string]$version, [switch]$Update) {
  $file = (Get-ChildItem "made\$version\*-setup.exe").FullName
  $say = if ($Update) { '/S /UPDATE' } else { '/S' }
  $took = Measure-Command { $script:code = (Start-Process $file -ArgumentList $say -Wait -PassThru).ExitCode }
  Write-Output ("RESULT   {0}{1} ({2:N2} MB): exit {3}, {4:N1} s; now version {5}, {6} files" -f $version, $(if ($Update) { ' as an update' }), ((Get-Item $file).Length / 1MB), $code, $took.TotalSeconds, (Version), (Count))
}
function Whole([string]$set) {
  $root = (Resolve-Path "sets\$set").Path; $wrong = 0
  foreach ($f in Get-ChildItem $root -Recurse -File) {
    $there = $app + $f.FullName.Substring($root.Length)
    if (!(Test-Path -LiteralPath $there) -or (Get-FileHash -LiteralPath $there).Hash -ne (Get-FileHash -LiteralPath $f.FullName).Hash) { $wrong++ }
  }
  Write-Output "RESULT   files of set $set missing or different: $wrong"
}
function Remove-It {
  Start-Process "$app\uninstall.exe" -ArgumentList '/S' -Wait
  for ($i = 0; $i -lt 60 -and (Test-Path "$app\uninstall.exe"); $i++) { Start-Sleep 1 }
  Start-Sleep 3
  Write-Output "RESULT   removed: listed '$(Version)', $(Count) files left, folder there: $(Test-Path $app), film there: $(Test-Path "$data\film.txt")"
  if (Test-Path $app) { Get-ChildItem $app -Recurse -File | ForEach-Object { "RESULT     left: $($_.FullName.Substring($app.Length))" }; Remove-Item -Recurse -Force $app }
}
New-Item -ItemType Directory -Force $data | Out-Null; Set-Content "$data\film.txt" 'a film'
"RESULT 1. full, small, removed"; Put 1.0.1; Put 1.0.2 -Update; Whole a; Remove-It
"RESULT 2. full, small, full with another Backstage, small, removed"; Put 1.0.1; Put 1.0.2 -Update; Put 1.0.3 -Update; Whole b; Put 1.0.4 -Update; Whole b; Remove-It
"RESULT 3. as today: full, full with another Backstage, removed"; Put 1.0.1; Put 1.0.3 -Update; Whole b; Remove-It
"RESULT 4. a small one by hand, with nothing there"; Put 1.0.2
"RESULT 5. a small one as an update, with nothing there"; Put 1.0.2 -Update
"RESULT 6. a small one by hand, over a full one"; Put 1.0.1; Put 1.0.2
"RESULT 7. a small one for another Backstage"; Put 1.0.4 -Update; Whole a; Remove-It
