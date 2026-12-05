<#
  Pulse pour Windows - paquet MSIX pour le Microsoft Store.

  Utilisé par la CI après « tauri build » : assemble pulse.exe, le manifeste et les visuels,
  puis crée Pulse-<version>.msix avec MakeAppx (SDK Windows). Le paquet n'est pas signé :
  c'est le Microsoft Store qui le signe après sa vérification.

    .\scripts\make-msix.ps1 -Exe windows\target\release\pulse.exe -OutDir out
#>
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Version inattendue : $version" }
# Le Store impose quatre nombres, le dernier à 0.
$msixVersion = "$version.0"

$id = Get-Content (Join-Path $root 'windows\msix\identity.json') -Raw | ConvertFrom-Json
foreach ($k in 'name', 'publisher', 'publisherDisplayName', 'storeName') {
  if (-not $id.$k) { throw "identity.json : « $k » manquant" }
}

$stage = Join-Path $OutDir 'msix-stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'Assets') | Out-Null

Copy-Item $Exe (Join-Path $stage 'pulse.exe')
Copy-Item (Join-Path $root 'windows\msix\Assets\*.png') (Join-Path $stage 'Assets')

$esc = { param($s) [System.Security.SecurityElement]::Escape([string]$s) }
$manifest = (Get-Content (Join-Path $root 'windows\msix\AppxManifest.template.xml') -Raw).
  Replace('{{NAME}}', (& $esc $id.name)).
  Replace('{{PUBLISHER}}', (& $esc $id.publisher)).
  Replace('{{PUBLISHER_DISPLAY}}', (& $esc $id.publisherDisplayName)).
  Replace('{{STORE_NAME}}', (& $esc $id.storeName)).
  Replace('{{VERSION}}', $msixVersion)
[System.IO.File]::WriteAllText((Join-Path $stage 'AppxManifest.xml'), $manifest, [System.Text.UTF8Encoding]::new($false))

$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if (-not $makeappx) { throw 'MakeAppx introuvable (SDK Windows 10/11 requis).' }

$out = Join-Path $OutDir "Pulse-$version.msix"
& $makeappx.FullName pack /o /d $stage /p $out
if ($LASTEXITCODE -ne 0) { throw "MakeAppx a échoué (code $LASTEXITCODE)" }
Write-Host "Paquet MSIX : $out"
