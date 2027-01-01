<#
  Pulse pour Windows - construction de l'installateur

  Utilisation :
    .\build-windows.cmd             -> installateur dans le dossier « Pulse Win » à côté de ce dossier
    .\build-windows.cmd -OutDir D:\X -> autre dossier de sortie

  Prérequis (une seule fois) :
    - Node.js 22+ (ou le Node portable du dossier "node", comme pour l'APK) ;
    - Rust : https://rustup.rs (choix par défaut) ;
    - Visual Studio Build Tools, charge de travail « Développement Desktop en C++ ».
  WebView2 est déjà présent sur Windows 10 et 11.
#>
param(
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'Pulse Win')
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host "`nERREUR : $msg" -ForegroundColor Red; exit 1 }
function Run($exe, [string[]]$argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { Fail "'$exe $($argList -join ' ')' a échoué (code $LASTEXITCODE)." }
}

# ---------------------------------------------------------------- vérifications
Step 'Vérification des outils'

# Node.js « portable » : contenu du .zip officiel décompressé dans le sous-dossier "node"
$nodeDir = Join-Path $PSScriptRoot 'node'
$candidates = @(Join-Path $nodeDir 'node.exe')
if (Test-Path $nodeDir) {
  $candidates += Get-ChildItem -LiteralPath $nodeDir -Directory | ForEach-Object { Join-Path $_.FullName 'node.exe' }
}
$portable = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1 | ForEach-Object { Get-Item -LiteralPath $_ }
if ($portable) {
  $env:Path = "$($portable.DirectoryName);$env:Path"
  Write-Host "Node.js portable : $($portable.DirectoryName)"
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail 'Node.js est introuvable. Installe la version LTS (22 ou plus) depuis https://nodejs.org' }
$nodeMajor = [int]((& node -v).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 22) { Fail "Node.js $nodeMajor détecté : il faut la version 22 ou plus." }
Write-Host "Node.js $(& node -v)"

$cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if (Test-Path $cargoBin) { $env:Path = "$cargoBin;$env:Path" }
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Fail 'Rust est introuvable. Installe-le depuis https://rustup.rs (choix par défaut), puis relance ce script.'
}
Write-Host "Rust : $(& rustc --version)"

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vc = if (Test-Path $vswhere) {
  & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
}
if (-not $vc) {
  Fail 'Outils C++ de Visual Studio introuvables. Installe « Visual Studio Build Tools » avec la charge « Développement Desktop en C++ ».'
}
Write-Host "Outils C++ : $vc"

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
# Cache de compilation Rust (plusieurs Go) rangé à part, dans le dossier de sortie.
$env:CARGO_TARGET_DIR = Join-Path $OutDir 'target'
Write-Host "Dossier de sortie : $OutDir"

# ---------------------------------------------------------------- interface
Step 'Installation des dépendances'
# Versions exactes du fichier de verrouillage quand il existe (constructions reproductibles).
$lockStale = (Test-Path 'package-lock.json') -and
  ((Get-Item 'package.json').LastWriteTime -gt (Get-Item 'package-lock.json').LastWriteTime)
if ($lockStale) {
  # package.json a changé depuis la dernière installation : on recalcule package-lock.json.
  Write-Host 'package.json a changé : mise à jour de package-lock.json...' -ForegroundColor Yellow
  if (Test-Path 'node_modules') { Remove-Item 'node_modules' -Recurse -Force }
  Run 'npm' @('install', '--no-fund', '--no-audit')
}
elseif (Test-Path 'package-lock.json') {
  & npm ci --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) {
    # package.json a changé (nouvelle dépendance) : on met package-lock.json à jour.
    Write-Host 'Mise à jour de package-lock.json...' -ForegroundColor Yellow
    Run 'npm' @('install', '--no-fund', '--no-audit')
  }
}
else { Run 'npm' @('install', '--no-fund', '--no-audit') }

Step "Licences des composants Rust"
Run 'node' @('scripts/windows-notices.mjs')

Step "Compilation de l'interface"
Run 'npm' @('run', 'build')

# ---------------------------------------------------------------- application Windows
Step "Compilation de Pulse pour Windows (la première fois : 5 à 15 minutes)"
Push-Location windows
try { Run 'npx' @('--yes', '@tauri-apps/cli@2', 'build') } finally { Pop-Location }

$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$setup = Get-ChildItem (Join-Path $env:CARGO_TARGET_DIR 'release\bundle\nsis') -Filter '*.exe' |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $setup) { Fail 'Installateur introuvable après la construction.' }
$out = Join-Path $OutDir "Pulse-$version-setup.exe"
Copy-Item $setup.FullName $out -Force
Write-Host "`nTerminé : $out" -ForegroundColor Green
Write-Host "Double-clique ce fichier pour installer ou mettre à jour Pulse. Windows peut afficher un avertissement"
Write-Host "SmartScreen (installateur non signé) : « Informations complémentaires » puis « Exécuter quand même »."
