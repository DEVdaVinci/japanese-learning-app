"""Static companion to pack-audit.py for an existing Gradle OCR release.

python -I -B android-offline-assert.py --apk PATH [--sdk SDK]
Requires Android build-tools 34.0.0. Reads sources, staging and compiled
manifest only. Does not exercise the recognizer or observe runtime traffic.
"""
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent / "android"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def inspect_components(tree):
    # Use the APK's binary manifest so dependency-contributed components are included.
    # Parse direct attributes only. Nested intent or metadata names are unrelated.
    headers = list(re.finditer(r"(?m)^ *E: ([\w-]+)\b", tree))
    components = []
    for index, node in enumerate(headers):
        kind = node[1]
        if kind not in {"activity", "activity-alias", "provider", "receiver", "service"}:
            continue
        end = headers[index + 1].start() if index + 1 < len(headers) else len(tree)
        attrs = tree[node.end():end]
        name = re.search(r'android:name\(0x\w+\)="([^"]+)"', attrs)
        exported = re.search(r'android:exported\(0x\w+\)=\(type 0x12\)(0x\w+)', attrs)
        require(name and exported, "Missing explicit component name/export flag: " + kind)
        components.append((kind, name[1], int(exported[1], 16) != 0))
    app = re.search(r'(?m)^\s*A: package="([^"]+)"', tree)
    require(app, "Missing APK package name")
    public = [(kind, name) for kind, name, exported in components if exported]
    require(public == [("activity", app[1] + ".MainActivity")], f"Review exported components: {public}")
    require(any(".mlkit." in name for _, name, _ in components), "Expected ML Kit release components")
    print(f"PASS Only MainActivity exported among {len(components)} manifest components")
    transport = [name for _, name, _ in components if ".datatransport." in name]
    print(f"INFO {len(transport)} private DataTransport components. CCT backend metadata present: "
          f"{'CctBackendFactory' in tree}")


def inspect_photo():
    stage = ROOT / "build/generated/lessonJava"
    for name in ("MainActivity.java", "ocr/JapanesePhotoReader.java"):
        require((ROOT / name).read_bytes() == (stage / name).read_bytes(), "Stale Java staging: " + name)
    host = (ROOT / "MainActivity.java").read_text(encoding="utf8")
    reader = (ROOT / "ocr/JapanesePhotoReader.java").read_text(encoding="utf8")
    picker = host[host.index("class StudyPhoto"):host.index("startActivityForResult(picker, PICK_IMAGE)")]
    for token in ("ACTION_OPEN_DOCUMENT", "CATEGORY_OPENABLE", "EXTRA_LOCAL_ONLY, true", '"image/*"'):
        require(token in picker, "Review photo picker: " + token)
    grants = host[host.index("private Uri grantedDocument("):host.index("private Uri selectedDocument(")]
    for token in ("FLAG_GRANT_READ_URI_PERMISSION", "checkUriPermission(", "isDocumentUri(",
                  '!"content".equals(uri.getScheme())', "getClipData() != null"):
        require(token in grants, "Review incoming document grant: " + token)
    # The textbook page preview is a file input. The OCR image picker above
    # has a separate result code, MIME policy and cancellable decoder.
    chooser = host[host.index("public boolean onShowFileChooser("):host.index("public void onPermissionRequest(")]
    for token in ("view != browser", "LESSON_URL.equals(view.getUrl())", "documentTypes(params)",
                  "ACTION_OPEN_DOCUMENT", "CATEGORY_OPENABLE", "EXTRA_MIME_TYPES, types",
                  "EXTRA_LOCAL_ONLY, true", "FLAG_GRANT_READ_URI_PERMISSION", "PICK_DOCUMENT"):
        require(token in chooser, "Review local document picker: " + token)
    preview = host[host.index("private static String[] documentTypes("):host.index("private void validatePhoto(")]
    for token in ('new String[] {"image/jpeg", "image/png"}', "count == 2 && jpeg && png",
                  "grantedDocument(data)", "getContentResolver().getType(uri)", "validPreviewImage(uri, allowed)",
                  "8 * 1024 * 1024", "openInputStream(uri)", "0xffd8ffL", "0x89504e470d0a1a0aL",
                  "Math.min(remaining, buffer.length)", "source.read() == -1"):
        require(token in preview, "Review preview size, type or signature check: " + token)
    for token in ("takePersistableUriPermission", "setAllowContentAccess(true)",
                  "setAllowFileAccess(true)", "FLAG_GRANT_PERSISTABLE_URI_PERMISSION"):
        require(token not in host, "Review document or WebView access: " + token)
    result = host[host.index("!= PICK_IMAGE"):host.index("private void photoResult(")]
    require("validatePhoto(data, active);" in result and "photoReader == active" in result
            and "active.read(" not in result, "Review picker dispatch and cancellation")
    validation = host[host.index("private void validatePhoto("):host.index("protected void onActivityResult(")]
    steps = ["new Thread(", "grantedDocument(data)", "getContentResolver().getType(uri)",
             'mime.matches("(?i)image/', "runOnUiThread(", "destroyed || active != photoReader",
             "LESSON_URL.equals(browser.getUrl())", "selected == null", "active.read(this, selected",
             "photoReader == active", "photoResult(text, error)", ".start();"]
    offset = 0
    for step in steps:
        position = validation.find(step, offset)
        require(position >= 0, "Review URI validation and result ownership at " + step)
        offset = position + len(step)
    destroy = host[host.index("protected void onDestroy()"):]
    for token in ("photoReader.cancel()", "photoReader = null", 'removeJavascriptInterface("StudyPhoto")'):
        require(token in destroy, "Review activity cleanup: " + token)
    for token in ("takePersistableUriPermission", "ACTION_IMAGE_CAPTURE", "EXTRA_OUTPUT"):
        require(token not in host, "Review photo retention: " + token)
    for token in ("InputImage.fromBitmap(", "TAG_ORIENTATION", "bitmap.recycle()", "callback.result("):
        require(token in reader, "Review OCR lifecycle: " + token)
    for token in ("fromFilePath(", "TAG_GPS", "getLatLong(", "openOutputStream(", "FileOutputStream",
                  "createTempFile(", ".compress(", "Base64.", "evaluateJavascript("):
        require(token not in reader, "Review OCR metadata or output path: " + token)
    require(re.search(r'window\.photoResult\("\s*\+\s*JSONObject\.quote\(text\)\s*\+\s*","\s*\+\s*'
                      r'JSONObject\.quote\(error\)\s*\+\s*"\)"', host),
            "Review the OCR text/error callback")
    print("PASS Staged local picker, bounded JPEG/PNG preview, OCR bitmap and text/error bridge checks")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", type=Path, required=True)
    parser.add_argument("--sdk", type=Path)
    args = parser.parse_args()
    sdk = args.sdk or Path(os.getenv("ANDROID_HOME") or os.getenv("ANDROID_SDK_ROOT")
                           or Path.home() / "AppData/Local/Android/Sdk")
    aapt = sdk / "build-tools/34.0.0" / ("aapt.exe" if os.name == "nt" else "aapt")
    tree = subprocess.run([aapt, "dump", "xmltree", args.apk.resolve(strict=True), "AndroidManifest.xml"],
                          stdout=subprocess.PIPE, check=True, timeout=60).stdout.decode("utf-8")
    inspect_components(tree)
    inspect_photo()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"FAIL: {error}")
