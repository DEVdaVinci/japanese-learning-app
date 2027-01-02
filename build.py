"""Build the offline Android application using stock SDK tools."""
from pathlib import Path
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parent
os.chdir(root)
version = Path("VERSION").read_text().strip()
if not re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)", version):
    sys.exit("Expected major.minor.patch")
major, minor, patch = map(int, version.split("."))
code = major * 1000000 + minor * 1000 + patch
if minor >= 1000 or patch >= 1000 or not 0 < code <= 2100000000:
    sys.exit("Version outside the supported Android range")

sdk = Path(os.getenv("ANDROID_HOME") or Path.home() / "AppData/Local/Android/Sdk")
tools = sdk / "build-tools/34.0.0"
platform = sdk / "platforms/android-35/android.jar"
java = Path(os.environ["JAVA_HOME"]) / "bin"
out = Path("build")
out.mkdir(exist_ok=True)
work = out / "intermediate"
if work.exists():
    shutil.rmtree(work)
work.mkdir()

def lesson_assets():
    yield Path("index.html")
    for pattern in ("*.js", "*.css", "*.webmanifest", "audio/*.mp3", "audio/lesson/*.mp3",
                    "audio/README.md", "audio/LICENSE.txt", "icons/*.png", "course/**/*"):
        for path in sorted(Path(".").glob(pattern)):
            if path.name.endswith(("-test.js", "-check.js", ".test.js", ".spec.js")):
                continue
            if path.is_file():
                yield path

def asset_bytes(path):
    content = path.read_bytes()
    if path.suffix in {".html", ".js", ".css", ".webmanifest", ".json", ".md", ".txt", ".svg"}:
        # Match the repository's LF policy after an editor saves CRLF on Windows.
        return content.replace(b"\r\n", b"\n")
    return content

def run(*args):
    subprocess.run(list(map(str, args)), check=True)

def verify_lessons(apk):
    html = apk.read("assets/index.html").decode("utf-8")
    scripts = re.findall(r"""<script\b[^>]*\ssrc\s*=\s*["'](?:\./)?([^"']+)["']""", html, re.I)
    for script in [*scripts, "sw.js"]:
        if not apk.read("assets/" + script):
            sys.exit("Empty packaged script: " + script)
    mapping = apk.read("assets/course-audio.js").decode("utf-8")
    assignment = re.search(r"window\.CourseAudio\s*=\s*(\{.*\})\s*;?\s*$", mapping, re.S)
    if not assignment:
        sys.exit("Invalid course audio map")
    recordings = set(json.loads(assignment[1]).values())
    packaged = {name.removeprefix("assets/") for name in apk.namelist()
                if name.startswith("assets/audio/lesson/") and name.endswith(".mp3")}
    if not recordings or recordings != packaged:
        sys.exit("Course audio map and packaged recordings disagree: " + str(recordings ^ packaged))
    for path in recordings:
        clip = apk.getinfo("assets/" + path)
        if not clip.file_size or clip.compress_type != zipfile.ZIP_STORED:
            sys.exit("Empty or compressed lesson recording: " + path)

exe = ".exe" if os.name == "nt" else ""
run(tools / ("aapt2" + exe), "compile", "--dir", "android/res", "-o", work / "resources.zip")
unsigned = work / "base.apk"
run(tools / ("aapt2" + exe), "link", "-I", platform, "--manifest", "android/AndroidManifest.xml",
    "--version-code", code, "--version-name", version,
    "-o", unsigned, work / "resources.zip")
classes = work / "classes"
classes.mkdir()
run(java / ("javac" + exe), "--release", "8", "-classpath", platform, "-d", classes, "android/MainActivity.java")
run(java / ("java" + exe), "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8",
    "--min-api", "26", "--lib", platform, "--output", work, *sorted(classes.rglob("*.class")))
with zipfile.ZipFile(unsigned, "a") as apk:
    apk.write(work / "classes.dex", "classes.dex")
    # Use URL separators even in Windows ZIP headers. Keep MP3s seekable.
    for asset in lesson_assets():
        entry = zipfile.ZipInfo("assets/" + asset.as_posix())
        if asset.suffix not in {".mp3", ".png"}:
            entry.compress_type = zipfile.ZIP_DEFLATED
        apk.writestr(entry, asset_bytes(asset))
run(tools / ("zipalign" + exe), "-f", "4", unsigned, out / "unsigned.apk")
with zipfile.ZipFile(out / "unsigned.apk") as apk:
    verify_lessons(apk)
    for asset in lesson_assets():
        name = "assets/" + asset.as_posix()
        if apk.read(name) != asset_bytes(asset):
            sys.exit("Incorrect packaged asset: " + name)
print("Built", version, "versionCode", code)
