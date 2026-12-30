# A trial only: the real app and Backstage. On GitHub's computers only.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This installs and removes StoryStage: only on GitHub' }
$app = "$env:LOCALAPPDATA\StoryStage 2"; $data = "$env:LOCALAPPDATA\org.storystage.storystage2"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\StoryStage 2'
function Version { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }
function Program { (Get-FileHash "$app\storystage-desktop.exe").Hash.Substring(0, 16) }
function Put([string]$name, [string]$say) {
  $file = (Get-ChildItem "made\$name\*-setup.exe").FullName
  $took = Measure-Command { $script:code = (Start-Process $file -ArgumentList $say -Wait -PassThru).ExitCode }
  "RESULT   $name $say ({0:N2} MB): exit {1}, {2:N1} s; now version {3}, {4} files, program {5}" -f ((Get-Item $file).Length / 1MB), $code, $took.TotalSeconds, (Version), @(Get-ChildItem $app -Recurse -File).Count, (Program)
}
foreach ($name in 'full-1', 'small-1', 'small-2') {
  $list = & 7z l -slt (Get-ChildItem "made\$name\*-setup.exe").FullName | Where-Object { $_ -like 'Path = *' }
  "RESULT $name holds $($list.Count) things, $(@($list | Where-Object { $_ -match 'Path = (backstage|speech)\\' }).Count) of them kept files"
}
New-Item -ItemType Directory -Force $data | Out-Null; Set-Content "$data\film.txt" 'a film'
'RESULT the same version, full then small: is the program the same?'
Put full-1 '/S'
$mark = "$app\backstage\backstage.json"; $before = (Get-Item $mark).Length; Add-Content $mark 'changed by the trial'
Put small-1 '/S /UPDATE'
"RESULT   a changed kept file is left alone: $((Get-Item $mark).Length -gt $before)"
'RESULT a newer small one, then an older small one over it'
Put small-2 '/S /UPDATE'
Put small-1 '/S /UPDATE'
Start-Process "$app\uninstall.exe" -ArgumentList '/S' -Wait
for ($i = 0; $i -lt 90 -and (Test-Path "$app\uninstall.exe"); $i++) { Start-Sleep 1 }
Start-Sleep 5
"RESULT removed: listed '$(Version)', folder there: $(Test-Path $app), film there: $(Test-Path "$data\film.txt")"
