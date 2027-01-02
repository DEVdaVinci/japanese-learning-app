"""Read-only checks of an existing unsigned Android OCR release (Python 3.9+).

Run python -I pack-audit.py --apk PATH with Android SDK build-tools 34.0.0
and a Java runtime. No build, extraction, signing or device access.
"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parent
APP = "io.github.devdavinci.japaneselearninggap"
MODELS = "assets/mlkit-google-ocr-models/"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def inspect_manifest(aapt, apk):
    def dump(*args):
        return subprocess.run([aapt, "dump", args[0], apk, *args[1:]], check=True,
                              stdout=subprocess.PIPE, timeout=60).stdout.decode("utf-8")

    badges = dump("badging")
    manifest = dump("xmltree", "AndroidManifest.xml")
    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    require(re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version), "Invalid VERSION")
    major, minor, patch = map(int, version.split("."))
    code = major * 1000000 + minor * 1000 + patch
    require(minor < 1000 and patch < 1000 and 0 < code <= 2100000000, "Version outside Android range")
    expected = f"package: name='{APP}' versionCode='{code}' versionName='{version}'"
    require(badges.startswith(expected), f"Expected {expected}, got {badges.splitlines()[:1]}")
    for field in ("sdkVersion:'26'", "targetSdkVersion:'35'", "application-label:'Japanese Learning App'",
                  f"launchable-activity: name='{APP}.MainActivity'",
                  "uses-feature-not-required: name='android.hardware.microphone'"):
        require(field in badges, "Missing manifest entry: " + field)
    print(f"PASS {APP} {version} ({code}), SDK 26/35, launcher, optional microphone")

    permissions = set(re.findall(r"(?m)^uses-permission\S*:\s+name='([^']+)'", badges))
    allowed = {"android.permission.RECORD_AUDIO", APP + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"}
    require("android.permission.RECORD_AUDIO" in permissions, "Missing RECORD_AUDIO")
    require(not permissions - allowed, f"Unexpected permissions: {sorted(permissions - allowed)}")
    for permission in ("INTERNET", "ACCESS_NETWORK_STATE"):
        require("android.permission." + permission not in manifest, "Network permission: " + permission)
    require("application-debuggable" not in badges, "Debuggable package")
    for attr in ("allowBackup", "fullBackupContent", "usesCleartextTraffic"):
        require(re.search(rf"android:{attr}\(0x\w+\)=\(type 0x12\)0x0\b", manifest),
                f"Expected android:{attr}=false")
    print("PASS no network permissions, cleartext and app backup disabled, release manifest")


def check_unsigned(java, jar, apk, package):
    # A verifier failure alone could indicate a damaged signature or a failed JVM.
    require(not any(re.fullmatch(r"META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))", n, re.I)
                    for n in package.namelist()), "Found JAR manifest or signature entries")
    with apk.open("rb") as stream:
        stream.seek(package.start_dir - 16)
        require(stream.read(16) != b"APK Sig Block 42", "Found APK signing block")
    result = subprocess.run([java, "-jar", jar, "verify", "--verbose", apk], timeout=60,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    message = result.stdout.decode("utf-8", errors="replace").strip()
    require(result.returncode == 1 and "DOES NOT VERIFY" in message and
            re.findall(r"(?m)^ERROR: ([^\r\n]+)", message) == ["Missing META-INF/MANIFEST.MF"],
            f"Expected unsigned APK, apksigner returned {result.returncode}: {message[:400]}")
    print("PASS unsigned APK, expected apksigner missing-manifest result and no signing block")


def check_assets(package):
    names = set(package.namelist())
    require(len(names) == len(package.infolist()), "Duplicate APK entries")
    corrupt = package.testzip()
    require(corrupt is None, f"Corrupt APK entry: {corrupt}")

    def present(name):
        require(name in names and package.getinfo(name).file_size > 0, "Empty or missing: " + name)

    for name in ("index.html", "voice.js", "document-save.js", "course-audio.js", "imports.js"):
        present("assets/" + name)
    prefix = MODELS + "gocr/gocr_models/line_recognition_legacy_mobile/Jpan_ctc"
    for suffix in ("_cpu.binarypb", "/optical/assets.extra/LabelMap.pb",
                   "/optical/conv_model.fb", "/optical/lstm_model.fb"):
        present(prefix + suffix)
    require(any(n.startswith(MODELS) and "gocrjapanese" in n and n.endswith("_recognizer.binarypb")
                and package.getinfo(n).file_size for n in names), "Missing Japanese OCR recognizer")
    for abi in ("arm64-v8a", "armeabi-v7a", "x86", "x86_64"):
        present(f"lib/{abi}/libmlkit_google_ocr_pipeline.so")
    markers = {b"/JapanesePhotoReader;", b"/JapaneseTextRecognizerOptions;", b"onPermissionRequest",
               b"StudyDocuments", b"android.intent.action.CREATE_DOCUMENT", b"studyDocumentResult"}
    for name in names:
        if re.fullmatch(r"classes\d*\.dex", name):
            dex = package.read(name)
            markers = {marker for marker in markers if marker not in dex}
    require(not markers, f"Missing OCR, recording or document export markers: {sorted(markers)}")
    print("PASS Japanese OCR model, recognizer, four native ABIs, DEX markers for document saving, OCR and microphone, voice assets")

    mapping = package.read("assets/course-audio.js").decode("utf-8")
    match = re.search(r"window\.CourseAudio\s*=\s*(\{.*\})\s*;?\s*$", mapping, re.S)
    require(match, "Invalid course recording map")
    lesson = {"assets/" + path for path in json.loads(match[1]).values()}
    clips = {n for n in names if n.startswith("assets/audio/") and n.endswith(".mp3")}
    require(lesson and lesson == {n for n in clips if n.startswith("assets/audio/lesson/")},
            "Recording map and bundled lessons disagree")
    expected = {"assets/" + p.relative_to(ROOT).as_posix() for p in (ROOT / "audio").rglob("*.mp3")}
    require(clips == expected, f"Audio inventory mismatch: {sorted(clips ^ expected)[:5]}")
    for name in sorted(clips):
        present(name)
        require(package.getinfo(name).compress_type == zipfile.ZIP_STORED, "Compressed audio: " + name)
        require(package.read(name) == (ROOT / name.removeprefix("assets/")).read_bytes(),
                "Modified packaged recording: " + name)
    print(f"PASS {len(clips)} uncompressed recordings identical to source, {len(lesson)} lesson clips")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", required=True, type=Path, help="existing unsigned release APK")
    parser.add_argument("--sdk", type=Path, help="Android SDK root (defaults to ANDROID_HOME or user SDK)")
    args = parser.parse_args()
    sdk = args.sdk or Path(os.getenv("ANDROID_HOME") or os.getenv("ANDROID_SDK_ROOT")
                           or Path.home() / "AppData/Local/Android/Sdk")
    tools = sdk / "build-tools/34.0.0"
    java = Path(os.environ["JAVA_HOME"]) / "bin/java" if os.getenv("JAVA_HOME") else "java"
    apk = args.apk.resolve(strict=True)
    with zipfile.ZipFile(apk) as package:
        inspect_manifest(tools / ("aapt.exe" if os.name == "nt" else "aapt"), apk)
        check_unsigned(java, tools / "lib/apksigner.jar", apk, package)
        check_assets(package)
    print("Static checks only. Device testing still needs to verify offline recognition, playback, "
          "recording permissions, data transfer behavior and signed upgrades.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, AttributeError, TypeError, zipfile.BadZipFile,
            subprocess.SubprocessError) as error:
        sys.exit(f"FAIL: {error}")
