# Checks the Windows app's signatures after `tauri build` (WP15.4, decision 0085, spec 05
# section 4.5). The installers are checked, then opened: the NSIS installer is installed into a
# folder, the MSI is unpacked, and every .exe and .dll in them must be signed too. A signature
# counts only if Windows calls it valid and it names the publisher; with -RequireTimestamp it
# must also carry a timestamp, which Artifact Signing's three-day certificates need.
#
#   pwsh check-windows-signatures.ps1 -Bundle <target>/release/bundle -Publisher "Sensonido Limited" -RequireTimestamp

param(
  [Parameter(Mandatory)] [string] $Bundle,
  [Parameter(Mandatory)] [string] $Publisher,
  [switch] $RequireTimestamp
)

$ErrorActionPreference = 'Stop'
$failed = 0
$checked = 0

function Test-Signed([System.IO.FileInfo] $File, [string] $Shown) {
  $signature = Get-AuthenticodeSignature -LiteralPath $File.FullName
  $name = if ($signature.SignerCertificate) {
    $signature.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
  } else { '' }
  $problems = @()
  if ($signature.Status -ne 'Valid') { $problems += "status $($signature.Status)" }
  if ($name -ne $Publisher) { $problems += "signed by '$name'" }
  if ($RequireTimestamp -and -not $signature.TimeStamperCertificate) { $problems += 'no timestamp' }
  $script:checked++
  if ($problems.Count -eq 0) {
    Write-Output "PASS  $Shown"
  } else {
    Write-Output "FAIL  ${Shown}: $($problems -join ', ')"
    $script:failed++
  }
}

function Test-Folder([string] $Folder, [string] $Label) {
  $files = @(Get-ChildItem -LiteralPath $Folder -Recurse -File -Include *.exe, *.dll)
  if ($files.Count -eq 0) {
    Write-Output "FAIL  ${Label}: no .exe or .dll inside"
    $script:failed++
  }
  foreach ($file in $files) {
    Test-Signed $file "$Label > $($file.FullName.Substring($Folder.Length + 1))"
  }
}

$work = Join-Path ([System.IO.Path]::GetTempPath()) "storystage-signatures-$PID"
New-Item -ItemType Directory -Force $work | Out-Null

$installers = @(Get-ChildItem -LiteralPath (Join-Path $Bundle 'nsis') -Filter *-setup.exe -File -ErrorAction SilentlyContinue)
$packages = @(Get-ChildItem -LiteralPath (Join-Path $Bundle 'msi') -Filter *.msi -File -ErrorAction SilentlyContinue)
if ($installers.Count + $packages.Count -eq 0) { throw "no installer under $Bundle" }

foreach ($installer in $installers) {
  Test-Signed $installer $installer.Name
  # /S is silent and /D the folder; Tauri's NSIS script takes both.
  $into = Join-Path $work "nsis-$($installer.BaseName)"
  $run = Start-Process -FilePath $installer.FullName -ArgumentList '/S', "/D=$into" -Wait -PassThru
  if ($run.ExitCode -ne 0) { throw "$($installer.Name) exited with $($run.ExitCode)" }
  Test-Folder $into $installer.Name
  $uninstaller = Join-Path $into 'uninstall.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait | Out-Null
  } else {
    Write-Output "FAIL  $($installer.Name): no uninstall.exe"
    $failed++
  }
}

foreach ($package in $packages) {
  Test-Signed $package $package.Name
  # An administrative install unpacks the MSI's files without installing them.
  $into = Join-Path $work "msi-$($package.BaseName)"
  $run = Start-Process -FilePath msiexec.exe -ArgumentList '/a', "`"$($package.FullName)`"", '/qn', "TARGETDIR=`"$into`"" -Wait -PassThru
  if ($run.ExitCode -ne 0) { throw "$($package.Name): msiexec /a exited with $($run.ExitCode)" }
  Test-Folder $into $package.Name
}

Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
Write-Output "$checked signatures checked, $failed failed"
if ($failed -gt 0) { exit 1 }
