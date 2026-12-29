"""Build the offline Android application using stock SDK tools."""
from pathlib import Path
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
(work / "assets").mkdir()
# Match the repository's LF policy even after an editor saves CRLF on Windows.
(work / "assets/index.html").write_bytes(Path("index.html").read_bytes().replace(b"\r\n", b"\n"))

def run(*args):
    subprocess.run(list(map(str, args)), check=True)

exe = ".exe" if os.name == "nt" else ""
run(tools / ("aapt2" + exe), "compile", "--dir", "android/res", "-o", work / "resources.zip")
unsigned = work / "base.apk"
run(tools / ("aapt2" + exe), "link", "-I", platform, "--manifest", "android/AndroidManifest.xml",
    "--version-code", code, "--version-name", version, "-A", work / "assets",
    "-o", unsigned, work / "resources.zip")
classes = work / "classes"
classes.mkdir()
run(java / ("javac" + exe), "--release", "8", "-classpath", platform, "-d", classes, "android/MainActivity.java")
run(java / ("java" + exe), "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8",
    "--min-api", "26", "--lib", platform, "--output", work, *sorted(classes.rglob("*.class")))
with zipfile.ZipFile(unsigned, "a") as apk:
    apk.write(work / "classes.dex", "classes.dex")
    for asset in sorted(Path("audio").iterdir()):
        if asset.suffix in {".mp3", ".md", ".txt"}:
            apk.write(asset, "assets/" + asset.as_posix())
run(tools / ("zipalign" + exe), "-f", "4", unsigned, out / "unsigned.apk")
print("Built", version, "versionCode", code)
