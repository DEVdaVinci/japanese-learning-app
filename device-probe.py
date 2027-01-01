"""Read-only Android preflight. Never invokes Gradle, adb or the emulator."""
import argparse
from html import escape
import os
from pathlib import Path
import re
import sys
from zipfile import ZipFile, BadZipFile


def setting(name, default):
    return Path(os.getenv(name) or default)


def inspect():
    sdk = setting("ANDROID_HOME", setting("LOCALAPPDATA", Path.home() / "AppData/Local") / "Android/Sdk")
    gradle = setting("GRADLE_USER_HOME", Path.home() / ".gradle")
    caches = {gradle / "caches", setting("GRADLE_RO_DEP_CACHE", gradle / "caches")}
    java = setting("JAVA_HOME", "C:/Program Files/Android/Android Studio/jbr")
    exe = ".exe" if os.name == "nt" else ""
    release = java / "release"
    version = re.search(r'^JAVA_VERSION="(\d+)', release.read_text("utf-8"), re.M) if release.is_file() else None
    compiler = java / "bin" / ("javac" + exe)
    yield "Toolchain", "JDK 17 or 21", bool(version and version[1] in ("17", "21") and compiler.is_file())
    yield "Toolchain", "Android platform 35", (sdk / "platforms/android-35/android.jar").is_file()
    for name in ("aapt2" + exe, "lib/d8.jar", "zipalign" + exe):
        yield "Toolchain", "Build tools 34.0.0 / " + name, (sdk / "build-tools/34.0.0" / name).is_file()

    launcher = "gradle.bat" if os.name == "nt" else "gradle"
    yield "Photo build", "Gradle 8.9 distribution", any(
        (gradle / "wrapper/dists").glob(f"gradle-8.9-*/*/gradle-8.9/bin/{launcher}"))
    for group, module, revision, suffix in (
        ("com.android.application", "com.android.application.gradle.plugin", "8.7.3", "pom"),
        ("com.android.tools.build", "gradle", "8.7.3", "jar"),
        ("com.google.mlkit", "text-recognition-japanese", "16.0.1", "aar"),
    ):
        filename = f"{module}-{revision}.{suffix}"
        yield "Photo build", filename, any(
            path.is_file() for cache in caches
            for path in (cache / "modules-2/files-2.1" / group / module / revision).glob("*/" + filename)
        )

    yield "Synthetic emulator", "Emulator binary", (sdk / "emulator" / ("emulator" + exe)).is_file()
    image = sdk / "system-images/android-33/google_apis/x86_64"
    for name in ("system.img", "userdata.img", "kernel-ranchu", "ramdisk.img", "vendor.img"):
        yield "Synthetic emulator", "API 33 Google APIs x86_64 / " + name, (image / name).is_file()


def inspect_apk(apk):
    with ZipFile(apk) as package:
        names = package.namelist()
        yield "APK", "Lesson page", "assets/index.html" in names
        dex = [name for name in names if re.fullmatch(r"classes\d*\.dex", name)]
        reader = options = False
        for name in dex:
            content = package.read(name)
            reader |= b"/JapanesePhotoReader;" in content
            options |= b"Lcom/google/mlkit/vision/text/japanese/JapaneseTextRecognizerOptions;" in content
        yield "APK", "Photo reader", reader
        yield "APK", "Japanese recognizer options", options
        yield "APK", "x86_64 native libraries for emulator", any(
            name.startswith("lib/x86_64/") and name.endswith(".so") for name in names)


def show(rows, html):
    if html:
        print("""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Japanese photo reading check</title>
<style>
body{max-width:42rem;margin:auto;padding:1.5rem;color:#183837;background:#fbfaf5;font:1rem/1.55 system-ui}
h1,h2{font-family:Georgia,serif;font-weight:400}
ul{list-style:none;padding:0;border:1px solid #ccd9cf;border-radius:1rem;background:#fffefa}
li{display:flex;justify-content:space-between;gap:1rem;padding:.8rem;overflow-wrap:anywhere}
li+li{border-top:1px solid #ccd9cf}strong{color:#226044}strong.missing{color:#9e381f}
.sample{font:clamp(2rem,8vw,4rem)/1.6 sans-serif;padding:1em .25em;text-align:center;background:white;color:black}
@media print{main>*:not(.sample){display:none}}
</style><main><h1>Japanese photo reading check</h1>
<p>These checks look for local files. Verify the build and test photo reading offline before release.</p>""")
    previous = None
    for group, label, present in rows:
        if group != previous:
            if html and previous:
                print("</ul>")
            print(f"<h2>{escape(group)}</h2><ul role='list'>" if html else "\n" + group)
            previous = group
        status = "Found" if present else "Missing"
        if html:
            print(f"<li><span>{escape(label)}</span><strong class='{status.lower()}'>{status}</strong></li>")
        else:
            print(f"  {status:7}  {label}")
    if html:
        print("""</ul><h2>Sample for photo reading</h2>
<p>Capture just this card as a PNG. Check both lines on the first offline run.</p>
<p class="sample" lang="ja">日本語の勉強<br>今日は晴れです</p></main></html>""")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", type=Path, help="Inspect an unsigned build copy for OCR markers")
    parser.add_argument("--html", action="store_true", help="Write an offline HTML report to standard output")
    args = parser.parse_args()
    try:
        rows = list(inspect())
        if args.apk:
            rows.extend(inspect_apk(args.apk))
    except (OSError, BadZipFile) as error:
        parser.error(str(error))
    if args.html:
        sys.stdout.reconfigure(encoding="utf-8")
    show(rows, args.html)
    return int(any(not present and group != "Synthetic emulator" for group, _, present in rows))


if __name__ == "__main__":
    sys.exit(main())
