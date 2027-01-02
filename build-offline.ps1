# Local unsigned OCR build. -AuditOnly checks an existing build without starting Gradle.
[CmdletBinding()]
param(
    [switch]$AuditOnly,
    [string]$GradlePath
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$priorJava = $env:JAVA_HOME
$priorSdk = $env:ANDROID_HOME
Push-Location -LiteralPath $PSScriptRoot
try {
    if (!$env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
    if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = "$HOME\AppData\Local\Android\Sdk" }
    $jdk = Get-Content -LiteralPath "$env:JAVA_HOME\release"
    if (!($jdk -match '^JAVA_VERSION="(17|21)(\.|")') -or
        !(Test-Path -LiteralPath "$env:JAVA_HOME\bin\javac.exe" -PathType Leaf)) {
        throw 'Set JAVA_HOME to JDK 17 or 21.'
    }
    $cache = if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } else { "$HOME\.gradle" }
    if (!$GradlePath) {
        $GradlePath = Get-ChildItem -Path "$cache\wrapper\dists\gradle-8.9-*\*\gradle-8.9\bin\gradle.bat" -File -ErrorAction SilentlyContinue |
            Sort-Object FullName | Select-Object -First 1 -ExpandProperty FullName
        if (!$GradlePath -and $env:GRADLE_HOME) { $GradlePath = "$env:GRADLE_HOME\bin\gradle.bat" }
        if (!$GradlePath) { $GradlePath = (Get-Command gradle.bat -CommandType Application -ErrorAction SilentlyContinue).Source }
    }
    if (!$GradlePath -or !(Test-Path -LiteralPath $GradlePath -PathType Leaf)) {
        throw 'Provide a local Gradle 8.9 bin\gradle.bat with -GradlePath or seed the wrapper cache.'
    }
    $gradle = Get-Item -LiteralPath $GradlePath
    if ($gradle.Name -ne 'gradle.bat' -or
        !(Test-Path -LiteralPath "$($gradle.Directory.Parent.FullName)\lib\gradle-launcher-8.9.jar" -PathType Leaf)) {
        throw 'Expected Gradle 8.9 bin\gradle.bat and its matching launcher JAR.'
    }
    if (!$AuditOnly) {
        & $gradle.FullName -p android --offline --no-daemon --console=plain '-Pandroid.builder.sdkDownload=false' assembleRelease
        if ($LASTEXITCODE -ne 0) { throw "Offline assembleRelease failed ($LASTEXITCODE)." }
    }
    $apk = 'android/build/outputs/apk/release/JapaneseLearningApp-release-unsigned.apk'
    python -I -B pack-audit.py --apk $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK audit failed.' }
    $probe = python -I -B device-probe.py --apk $apk
    $probeExit = $LASTEXITCODE
    $probe | Write-Output
    # The probe checks wrapper caches only. The standalone distribution was checked above.
    if ($probeExit -ne 0) {
        $missing = @($probe -match '^\s*Missing\s+' -notmatch '^\s*Missing\s+(Emulator binary|API 33 Google APIs x86_64 / .+)$')
        if ($probeExit -ne 1 -or $missing.Count -ne 1 -or $missing[0].Trim() -notmatch '^Missing\s+Gradle 8\.9 distribution$') {
            throw 'Device preflight failed.'
        }
        Write-Output "Using installed Gradle 8.9 at $($gradle.FullName) instead of the wrapper cache."
    }
    node assets-check.mjs --gradle
    if ($LASTEXITCODE -ne 0) { throw 'Staged lesson checks failed.' }
    # Gradle Sync preserves the exact file bytes, including line endings.
    @'
from pathlib import Path
import sys
from zipfile import ZipFile

stage = Path("android/build/generated/lessonAssets")
patterns = ("index.html", "*.js", "*.css", "*.webmanifest", "icons/*.png", "course/**/*",
            "audio/*.mp3", "audio/lesson/**/*", "audio/README.md", "audio/LICENSE.txt")
expected = {p for pattern in patterns for p in Path(".").glob(pattern)
            if p.is_file() and not p.name.endswith(("-test.js", "-check.js", ".test.js", ".spec.js"))}
actual = {p.relative_to(stage) for p in stage.rglob("*") if p.is_file()}
if not actual or actual != expected:
    sys.exit("Gradle staging inventory mismatch: " + ", ".join(map(str, sorted(actual ^ expected))))
with ZipFile(sys.argv[1]) as package:
    stale = []
    for path in sorted(expected):
        raw = path.read_bytes()
        if (stage / path).read_bytes() != raw or package.read("assets/" + path.as_posix()) != raw:
            stale.append(str(path))
    if stale:
        sys.exit("Stale Gradle assets. Rebuild after source changes: " + ", ".join(stale))
print(f"Verified {len(expected)} exact source, Gradle staging and APK asset matches.")
'@ | python -I -B - $apk
    if ($LASTEXITCODE -ne 0) { throw 'Packaged asset comparison failed.' }
    Write-Output "Verified unsigned candidate: $PSScriptRoot\$apk"
}
finally {
    $env:JAVA_HOME = $priorJava
    $env:ANDROID_HOME = $priorSdk
    Pop-Location
}
