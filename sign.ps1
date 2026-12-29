# Run from a local Windows account. Only the public certificate fingerprint goes into Git.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$folder = Join-Path $env:LOCALAPPDATA 'JapaneseLearningGap\signing'
$key = Join-Path $folder 'release.p12'
$secret = Join-Path $folder 'password.dpapi'
$pin = Join-Path $PSScriptRoot 'certificate.sha256'
$signer = Join-Path $env:ANDROID_HOME 'build-tools\34.0.0\apksigner.bat'
$version = (Get-Content VERSION -Raw).Trim()
$apk = "build/JapaneseLearningApp-$version.apk"
if (!(Test-Path 'build/unsigned.apk')) { throw 'Build the application first.' }
if (!(Test-Path $key)) {
    if ((Test-Path $pin) -or (Test-Path $secret)) { throw 'Restore the original release key before signing.' }
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    $random = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
    $password = ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force
    $password | ConvertFrom-SecureString | Set-Content $secret
}
$password = Get-Content $secret | ConvertTo-SecureString
$env:JLG_SIGN_PASS = [System.Net.NetworkCredential]::new('', $password).Password
try {
    if (!(Test-Path $key)) {
        & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $key -alias release -keyalg RSA -keysize 3072 -validity 15000 -storetype PKCS12 -storepass:env JLG_SIGN_PASS -dname 'CN=Japanese Learning App'
        if ($LASTEXITCODE) { throw 'Signing key creation failed' }
    }
    & $signer sign --ks $key --ks-key-alias release --ks-pass env:JLG_SIGN_PASS --out $apk build/unsigned.apk
    if ($LASTEXITCODE) { throw 'Signing failed' }
    $info = & $signer verify --verbose --print-certs $apk
    if ($LASTEXITCODE) { throw 'Signature verification failed' }
    $info | Select-String 'Verified using v2|certificate SHA-256 digest'
    $fingerprint = ($info | Select-String '^Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})$').Matches[0].Groups[1].Value
    if (!$fingerprint) { throw 'Missing certificate' }
    if (Test-Path $pin) {
        if ($fingerprint -ne (Get-Content $pin -Raw).Trim()) { throw 'Unexpected release certificate' }
    } else {
        Set-Content $pin $fingerprint -Encoding ascii
    }
    Get-FileHash $apk | Select-Object -ExpandProperty Hash
} finally {
    Remove-Item Env:JLG_SIGN_PASS
}
