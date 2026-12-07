$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path $PSScriptRoot -Parent
$pkgJson = Get-Content (Join-Path $projectRoot "package.json") -Raw | ConvertFrom-Json
$appVersion = [string]$pkgJson.version
$verParts = $appVersion.Split('.') | ForEach-Object { [int]$_ }
$versionCode = ($verParts[0] * 10000) + ($verParts[1] * 100) + $verParts[2]

$jdkBase = "$env:LOCALAPPDATA\VitacoreAndroid\jdk"
$sdkRoot = "$env:LOCALAPPDATA\Android\Sdk"

$javaExe = Get-ChildItem -Path $jdkBase -Recurse -Filter "java.exe" | Select-Object -First 1
if (-not $javaExe) { throw "OpenJDK 21 not found in $jdkBase" }
$jdkHome = Split-Path (Split-Path $javaExe.FullName -Parent) -Parent

$env:JAVA_HOME = $jdkHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$buildToolsDir = Get-ChildItem -Path (Join-Path $sdkRoot "build-tools") -Directory | Sort-Object Name -Descending | Select-Object -First 1
$env:Path = "$jdkHome\bin;$sdkRoot\platform-tools;$($buildToolsDir.FullName);$env:Path"

$androidDir = Join-Path $projectRoot "android"
$androidReleaseDir = Join-Path $projectRoot "release\android"
New-Item -ItemType Directory -Force -Path $androidReleaseDir | Out-Null

# Sync web assets from dist/ into Android assets/public
$publicAssets = Join-Path $androidDir "app\src\main\assets\public"
if (Test-Path $publicAssets) { Remove-Item -Recurse -Force "$publicAssets\*" -ErrorAction SilentlyContinue }
Copy-Item -Recurse -Force (Join-Path $projectRoot "dist\*") $publicAssets

# Sync versionCode & versionName into android/app/build.gradle
$appGradle = Join-Path $androidDir "app\build.gradle"
$gradleText = Get-Content $appGradle -Raw
$gradleText = $gradleText -replace 'versionCode\s+\d+', "versionCode $versionCode"
$gradleText = $gradleText -replace 'versionName\s+"[^"]+"', "versionName `"$appVersion`""
Set-Content -Path $appGradle -Value $gradleText -NoNewline

# Generate Aurex release signing keystore if missing
$keystorePath = Join-Path $androidDir "app\aurex-release.keystore"
if (-not (Test-Path $keystorePath)) {
  Write-Host "[1/3] Generating Aurex release signing keystore..."
  & "$jdkHome\bin\keytool.exe" -genkey -v -keystore $keystorePath -storepass "aurex2026" -keypass "aurex2026" -alias "aurex" -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Aurex Finance, OU=KIT AXIS, O=Aurex, L=Cairo, ST=Cairo, C=EG"
  if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

Push-Location $androidDir
try {
  Write-Host "[2/3] Building Aurex v$appVersion (code $versionCode) Release APK..."
  & .\gradlew.bat assembleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease failed" }
} finally {
  Pop-Location
}

$unsignedApk = Join-Path $androidDir "app\build\outputs\apk\release\app-release-unsigned.apk"
$alignedApk  = Join-Path $androidDir "app\build\outputs\apk\release\app-release-aligned.apk"
$assetName   = "Aurex_v$appVersion.apk"
$finalApk    = Join-Path $androidReleaseDir $assetName

if (-not (Test-Path $unsignedApk)) { throw "Unsigned APK not found at $unsignedApk" }

$zipalign = Join-Path $buildToolsDir.FullName "zipalign.exe"
$apksigner = Join-Path $buildToolsDir.FullName "apksigner.bat"

Write-Host "[3/3] Aligning, signing (v2/v3), and publishing APK..."
if (Test-Path $alignedApk) { Remove-Item -Force $alignedApk }
& $zipalign -f -v 4 $unsignedApk $alignedApk | Out-Null
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

if (Test-Path $finalApk) { Remove-Item -Force $finalApk }
& $apksigner sign --ks $keystorePath --ks-key-alias "aurex" --ks-pass "pass:aurex2026" --key-pass "pass:aurex2026" --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& $apksigner verify --verbose $finalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

# Keep ONLY the latest 1 APK in release\android and release\
Get-ChildItem -Path $projectRoot\release -Filter "Aurex_v*.apk" -File -ErrorAction SilentlyContinue | Remove-Item -Force
Copy-Item -Force $finalApk (Join-Path $projectRoot "release\$assetName")

$apkFile = Get-Item $finalApk
$manifestObj = [ordered]@{
  available    = $true
  version      = $appVersion
  versionCode  = $versionCode
  assetName    = $assetName
  downloadPath = "/api/mobile/apk-download"
  size         = $apkFile.Length
  releasedAt   = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
  releaseNotes = "تحديث تطبيق Aurex للأندرويد الإصدار v$appVersion"
}
$manifestPath = Join-Path $androidReleaseDir "latest.json"
$manifestObj | ConvertTo-Json -Depth 3 | Set-Content -Path $manifestPath -Encoding UTF8

$allApks = Get-ChildItem -Path $androidReleaseDir -Filter "Aurex_v*.apk" -File | Where-Object { $_.Name -ne $assetName }
$allApks | ForEach-Object { Remove-Item -Force $_.FullName }

Write-Host "APK_RELEASE_READY=$finalApk"
$apkFile | Select-Object Name, @{Name="SizeMB";Expression={[math]::Round($_.Length/1MB,2)}}
