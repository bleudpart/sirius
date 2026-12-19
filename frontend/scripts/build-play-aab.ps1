# Construit l'AAB et l'APK release signés (fr.sirius_assistant.app).
# Les secrets sont saisis en masqué et ne restent que dans ce processus.
$ErrorActionPreference = "Stop"
$frontend = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $frontend "package.json") -Raw | ConvertFrom-Json).version

Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = "Choisissez votre clé d'importation Play (.jks ou .keystore)"
$dialog.Filter = "Clé Android (*.jks;*.keystore)|*.jks;*.keystore|Tous les fichiers (*.*)|*.*"
if ($dialog.ShowDialog() -ne "OK") { throw "Aucune clé choisie." }

function Read-Secret($prompt) {
  $secure = Read-Host $prompt -AsSecureString
  [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}

$env:SIRIUS_ANDROID_KEYSTORE = $dialog.FileName
$env:SIRIUS_ANDROID_STORE_PASSWORD = Read-Secret "Mot de passe du fichier de clé"
$env:SIRIUS_ANDROID_KEY_ALIAS = Read-Host "Alias de la clé (souvent 'upload' ou 'key0')"
$keyPassword = Read-Secret "Mot de passe de la clé (Entrée = identique)"
$env:SIRIUS_ANDROID_KEY_PASSWORD = if ($keyPassword) { $keyPassword } else { $env:SIRIUS_ANDROID_STORE_PASSWORD }
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr" }

try {
  Push-Location $frontend
  npm.cmd run mobile:build
  if ($LASTEXITCODE) { throw "Échec de la compilation web mobile." }
  & ".\node_modules\.bin\cap.cmd" sync android
  if ($LASTEXITCODE) { throw "Échec de cap sync." }
  Push-Location android
  .\gradlew.bat :app:bundleRelease :app:assembleRelease --no-configuration-cache
  if ($LASTEXITCODE) { throw "Échec de la construction de l'AAB et de l'APK." }
  Pop-Location
  $target = Join-Path $frontend "dist\SIRIUS-$version.aab"
  $apkTarget = Join-Path $frontend "dist\SIRIUS-$version.apk"
  Copy-Item "android\app\build\outputs\bundle\release\app-release.aab" $target -Force
  Copy-Item "android\app\build\outputs\apk\release\app-release.apk" $apkTarget -Force
  $keytool = Join-Path $env:JAVA_HOME "bin\keytool.exe"
  $certificate = & $keytool '-J-Duser.language=en' '-J-Duser.country=US' -printcert -jarfile $target
  if ($LASTEXITCODE) { throw "Échec de la lecture du certificat de signature de l'AAB." }
  $sha1 = @($certificate | Select-String '^\s*SHA1:\s*(?:[0-9A-F]{2}:){19}[0-9A-F]{2}\s*$')
  if ($sha1.Count -ne 1) { throw "Empreinte SHA-1 unique introuvable dans le certificat de l'AAB." }
  Write-Host "`nAAB prêt : $target" -ForegroundColor Green
  Write-Host "APK prêt : $apkTarget" -ForegroundColor Green
  Write-Host "Empreinte de la clé utilisée -> $($sha1[0].Line.Trim())"
  Write-Host "Elle doit être identique à Play Console > Test et publication > Intégrité de l'appli > Certificat de la clé d'importation (SHA-1)."
  Write-Host "Envoyez-le dans Play Console > ΣIRIUS > Tests internes > Créer une release."
} finally {
  Pop-Location
  Remove-Item Env:SIRIUS_ANDROID_STORE_PASSWORD, Env:SIRIUS_ANDROID_KEY_PASSWORD, Env:SIRIUS_ANDROID_KEY_ALIAS, Env:SIRIUS_ANDROID_KEYSTORE -ErrorAction SilentlyContinue
}
