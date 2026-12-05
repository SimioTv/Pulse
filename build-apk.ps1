<#
  Pulse - construction de l'APK Android (Windows)

  Utilisation :
    .\build-apk.cmd            -> APK de test (debug)
    .\build-apk.cmd -Release   -> APK signé pour l'usage quotidien (recommandé)
    .\build-apk.cmd -Dependencies -> liste des bibliothèques embarquées dans deps.txt (licences)

  Prérequis : Node.js 22+ et Android Studio (fournit le JDK 21 et le SDK Android).
#>
param(
  [switch]$Release,
  [switch]$Dependencies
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

if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
  $candidates = @(
    "$env:ProgramFiles\Android\Android Studio\jbr",
    "$env:LOCALAPPDATA\Programs\Android Studio\jbr",
    "${env:ProgramFiles(x86)}\Android\Android Studio\jbr"
  )
  $jbr = $candidates | Where-Object { Test-Path "$_\bin\java.exe" } | Select-Object -First 1
  if (-not $jbr) { Fail "JDK introuvable. Installe Android Studio, ou définis JAVA_HOME vers un JDK 21." }
  $env:JAVA_HOME = $jbr
}
# Gradle 8.14 ne fonctionne qu'avec Java 17 à 24. Android Studio récent fournit Java 25 :
# dans ce cas on utilise un JDK 21 dédié au projet (téléchargé une seule fois dans .\jdk).
function Get-JavaMajor([string]$jdkHome) {
  $rel = Join-Path $jdkHome 'release'
  if (-not (Test-Path -LiteralPath $rel)) { return 0 }
  $m = Select-String -LiteralPath $rel -Pattern 'JAVA_VERSION="(\d+)'
  if ($m) { return [int]$m.Matches[0].Groups[1].Value }
  return 0
}

$javaMajor = Get-JavaMajor $env:JAVA_HOME
if ($javaMajor -lt 17 -or $javaMajor -gt 24) {
  Write-Host "Java $javaMajor détecté, incompatible avec Gradle : utilisation d'un JDK 21 dédié."
  $jdkDir = Join-Path $PSScriptRoot 'jdk'
  $findJdk = {
    if (Test-Path -LiteralPath $jdkDir) {
      Get-ChildItem -LiteralPath $jdkDir -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } |
        Select-Object -First 1
    }
  }
  $jdk = & $findJdk
  if (-not $jdk) {
    Step 'Téléchargement du JDK 21 (Eclipse Temurin, environ 200 Mo, une seule fois)'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    $zip = Join-Path $env:TEMP 'pulse-temurin21.zip'
    try {
      Invoke-WebRequest -UseBasicParsing -OutFile $zip `
        -Uri 'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk'
    } catch {
      Fail "Téléchargement du JDK impossible ($($_.Exception.Message)). Télécharge le JDK 21 (.zip, Windows x64) sur https://adoptium.net et décompresse-le dans $jdkDir"
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $jdkDir -Force
    Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
    $jdk = & $findJdk
    if (-not $jdk) { Fail "JDK 21 introuvable dans $jdkDir après décompression." }
  }
  $env:JAVA_HOME = $jdk.FullName
}
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Write-Host "JDK : $env:JAVA_HOME (Java $(Get-JavaMajor $env:JAVA_HOME))"

if (-not $env:ANDROID_HOME) {
  $sdk = "$env:LOCALAPPDATA\Android\Sdk"
  if (-not (Test-Path $sdk)) { Fail "SDK Android introuvable. Ouvre Android Studio une première fois pour l'installer." }
  $env:ANDROID_HOME = $sdk
}
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Write-Host "SDK Android : $env:ANDROID_HOME"

# ---------------------------------------------------------------- liste des dépendances (licences)
if ($Dependencies) {
  if (-not (Test-Path 'android\gradlew.bat')) { Fail "Projet Android absent : lance d'abord build-apk.cmd une fois." }
  Step 'Liste des bibliothèques embarquées dans l APK (release)'
  $deps = Join-Path $PSScriptRoot 'deps.txt'
  Push-Location android
  try {
    & .\gradlew.bat app:dependencies --configuration releaseRuntimeClasspath --no-daemon -q *> $deps
    if ($LASTEXITCODE -ne 0) { Fail "Gradle a échoué : détails dans $deps" }
  } finally { Pop-Location }
  Write-Host "`nTerminé : $deps" -ForegroundColor Green
  exit 0
}

# ---------------------------------------------------------------- interface web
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

Step "Compilation de l'interface"
Run 'npm' @('run', 'build')

# ---------------------------------------------------------------- projet Android
# Si l'identifiant de l'app a changé, le projet Android est régénéré.
$appId = (Select-String -Path 'capacitor.config.ts' -Pattern "appId:\s*'([^']+)'").Matches[0].Groups[1].Value
if (Test-Path 'android\app\build.gradle') {
  $current = (Select-String -Path 'android\app\build.gradle' -Pattern 'applicationId\s+"([^"]+)"').Matches[0].Groups[1].Value
  if ($current -and $current -ne $appId) {
    $backup = "android-ancien-$($current -replace '\.', '-')"
    Step "Nouvel identifiant d'app ($current -> $appId) : régénération du projet Android"
    if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }
    Rename-Item -Path 'android' -NewName $backup
    Write-Host "L'ancien projet a été mis de côté dans $backup (tu peux le supprimer)."
  }
}
if (-not (Test-Path 'android')) {
  Step 'Création du projet Android (première fois)'
  Run 'npx' @('cap', 'add', 'android')
}

Step 'Synchronisation Capacitor'
Run 'npx' @('cap', 'sync', 'android')

Step "Application de l'identité Pulse (icônes, écran de démarrage, thème)"
Run 'node' @('scripts/prepare-android.mjs')

$sdkPath = $env:ANDROID_HOME -replace '\\', '\\'
Set-Content -Path 'android\local.properties' -Value "sdk.dir=$sdkPath" -Encoding ASCII

# ---------------------------------------------------------------- APK
if ($Release) {
  $keystore = Join-Path $PSScriptRoot 'pulse-release.keystore'
  $alias = 'pulse'

  $secure = Read-Host 'Mot de passe du keystore (6 caractères minimum)' -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  if ($plain.Length -lt 6) { Fail 'Mot de passe trop court.' }

  if (-not (Test-Path $keystore)) {
    Step 'Création de ta clé de signature personnelle (à conserver précieusement !)'
    Run "$env:JAVA_HOME\bin\keytool.exe" @(
      '-genkeypair', '-v', '-keystore', $keystore, '-alias', $alias,
      '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10000',
      '-storepass', $plain, '-keypass', $plain,
      '-dname', 'CN=Pulse, OU=Private, O=Private, C=FR'
    )
  }

  Step 'Construction de l APK signé (release)'
  Run 'npx' @(
    'cap', 'build', 'android',
    '--keystorepath', $keystore, '--keystorepass', $plain,
    '--keystorealias', $alias, '--keystorealiaspass', $plain,
    '--androidreleasetype', 'APK', '--signing-type', 'apksigner'
  )
  $apk = Get-ChildItem 'android\app\build\outputs\apk\release' -Filter '*.apk' |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $out = 'Pulse-release.apk'
} else {
  Step "Construction de l'APK de test (debug)"
  Push-Location android
  try { Run '.\gradlew.bat' @('assembleDebug', '--no-daemon') } finally { Pop-Location }
  $apk = Get-Item 'android\app\build\outputs\apk\debug\app-debug.apk' -ErrorAction SilentlyContinue
  $out = 'Pulse-debug.apk'
}

if (-not $apk) { Fail "APK introuvable après la construction." }
Copy-Item $apk.FullName $out -Force
Write-Host "`nTerminé : $(Join-Path $PSScriptRoot $out)" -ForegroundColor Green
Write-Host 'Copie ce fichier sur ton téléphone et ouvre-le pour l installer.'
