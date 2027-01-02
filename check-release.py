"""Run local release checks from any directory with Python 3.9+ and Node 22+.

    python -I check-release.py --list
    python -I check-release.py
    python -I check-release.py --browser --previous-html ../baseline/index.html
    python -I check-release.py --device --apk path/to/existing.apk

Use a trusted checkout with synthetic fixtures. Browser checks require local
Chromium (CHROME) and playwright-core (installed locally or PLAYWRIGHT_CORE).
Device preflight checks SDK and cache files only. No target is selected.
Exit codes: 0 selected checks passed, 1 failed, 2 invalid configuration,
130 interrupted. A timeout fails that check and the remaining checks continue.
"""
import argparse
import ast
import io
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import zipfile


ROOT = Path(__file__).resolve().parent
PYTHON = (sys.executable, "-I", "-B")
REGRESSIONS = (
    "check.mjs", "course-check.mjs", "web-package-test.mjs", "course-audit.mjs", "answer-audit.mjs", "release-map-test.mjs", "voice-check.mjs",
    "course-version-test.mjs", "testout-test.mjs", "startup-recovery-test.mjs",
    "abilities-test.mjs", "budget-test.mjs", "grading-test.mjs", "guidance-test.mjs",
    "field-review-test.mjs", "handoff-test.mjs", "import-outcomes-test.mjs", "imports-test.mjs",
    "legacy-grade-test.mjs", "listening-test.mjs", "offline-test.cjs",
    "placement-test.mjs", "practical-test.mjs", "recovery-test.mjs",
    "research-test.mjs", "vocab-study-test.mjs",
)
BROWSER = (
    "textbook-check.cjs", "dispute-check.cjs", "document-save-check.cjs", "local-mp3-check.cjs", "guidance-ui-check.cjs", "novel-kanji-check.cjs",
    "take-transfer-test.mjs", "voice-transfer-adversarial.mjs",
    "browser-check.cjs", "continuity-test.cjs", "integrity-test.cjs",
    "integrated-check.cjs", "study-risk.cjs", "course-path.cjs", "tools-check.cjs",
    "strict-check.cjs", "visual-check.cjs", "photo-check.cjs", "playback-check.cjs",
    "install-check.cjs", "consent-check.cjs", "policy-check.cjs", "study-plan-check.cjs", "experiment-check.cjs", "preferences-check.cjs", "word-audio-check.cjs", "reading-safety-check.cjs",
    "model-evidence-check.cjs", "novel-form-check.cjs",
)


def check_package(source):
    # build.py starts SDK commands at module scope. Only exercise its asset
    # helpers and ZIP writer, with an in-memory archive or a read-only copy.
    tree = ast.parse(Path("build.py").read_bytes())
    helpers = [item for item in tree.body if isinstance(item, ast.FunctionDef)
               and item.name in {"lesson_assets", "asset_bytes", "verify_lessons"}]
    writer, = [item for item in ast.walk(tree) if isinstance(item, ast.For)
               and ast.unparse(item.iter) == "lesson_assets()"
               and any(isinstance(call, ast.Attribute) and call.attr == "writestr"
                       for call in ast.walk(item))]
    scope = {"Path": Path, "zipfile": zipfile, "sys": sys, "json": json, "re": re}
    exec(compile(ast.Module(body=helpers, type_ignores=[]), "build.py", "exec"), scope)
    if source is None:
        source = io.BytesIO()
        with zipfile.ZipFile(source, "w") as package:
            scope["apk"] = package
            exec(compile(ast.Module(body=[writer], type_ignores=[]), "build.py", "exec"), scope)
    with zipfile.ZipFile(source) as package:
        scope["verify_lessons"](package)
        expected = {"assets/" + path.as_posix(): path for path in scope["lesson_assets"]()}
        entries = [name for name in package.namelist() if name.startswith("assets/")]
        if len(entries) != len(set(entries)):
            sys.exit("Duplicate packaged assets")
        for name, path in expected.items():
            # build.py writes normalized web text. Gradle Sync keeps original checkout bytes.
            if package.read(name) not in (scope["asset_bytes"](path), path.read_bytes()):
                sys.exit("Incorrect packaged bytes for " + name)
        print(f"Verified {len(expected)} packaged assets")


def run_check(label, command, timeout, env):
    print(f"\nRunning {label} (limit {timeout}s)", flush=True)
    try:
        process = subprocess.Popen(command, cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                   start_new_session=os.name != "nt")
        try:
            code = process.wait(timeout=timeout)
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            # Browser checks can own Chromium and helper processes.
            try:
                if os.name == "nt":
                    subprocess.run(["taskkill.exe", "/PID", str(process.pid), "/T", "/F"],
                                   check=True, timeout=10, stdout=subprocess.DEVNULL)
                else:
                    os.killpg(process.pid, signal.SIGKILL)
            except (OSError, subprocess.SubprocessError) as error:
                print(f"Could not stop process tree for {label}: {error}", flush=True)
                process.kill()
            process.wait(timeout=10)
            raise
    except subprocess.TimeoutExpired:
        print(f"TIMEOUT {label} after {timeout}s", flush=True)
        return False
    except OSError as error:
        print(f"ERROR {label}: {error}", flush=True)
        return False
    print(f"{'PASS' if code == 0 else 'FAIL'} {label} (exit {code})", flush=True)
    return code == 0


def positive(value):
    seconds = int(value)
    if seconds < 1:
        raise argparse.ArgumentTypeError("expected a positive number of seconds")
    return seconds


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--list", action="store_true", help="show the selected checks without running them")
    parser.add_argument("--timeout", type=positive, default=120, help="seconds per local check (default 120)")
    parser.add_argument("--browser-timeout", type=positive, default=300, help="seconds per browser script (default 300)")
    parser.add_argument("--browser", action="store_true", help="include browser suites and embedded Chromium cases")
    parser.add_argument("--previous-html", type=Path, help="trusted previous app HTML for --browser (or PREVIOUS_HTML)")
    parser.add_argument("--gradle", action="store_true", help="require existing Gradle copyLessons output")
    parser.add_argument("--apk", type=Path, help="also compare assets in an existing APK")
    parser.add_argument("--device", action="store_true", help="read-only device-probe.py preflight, including --apk if supplied")
    args = parser.parse_args()
    if args.previous_html and not args.browser:
        parser.error("--previous-html requires --browser")
    env = os.environ.copy()
    node = shutil.which("node") or "node"
    if not args.list:
        if sys.version_info < (3, 9) or not shutil.which("python" if os.name == "nt" else "python3"):
            parser.error("assets-check.mjs requires Python 3.9+ on PATH (python on Windows, python3 elsewhere)")
        if not shutil.which("node"):
            parser.error("install Node.js 22+ on PATH")
        if args.apk and not args.apk.is_file():
            parser.error("--apk requires an existing APK file")
    if args.browser and not args.list:
        chrome = env.get("CHROME")
        if not chrome or not Path(chrome).is_file():
            parser.error("set CHROME to a local Chromium executable")
        env["CHROME"] = str(Path(chrome).resolve())
        previous = args.previous_html or env.get("PREVIOUS_HTML")
        if not previous or not Path(previous).is_file() or Path(previous).samefile(ROOT / "index.html"):
            parser.error("supply a distinct previous index.html via --previous-html or PREVIOUS_HTML")
        env["PREVIOUS_HTML"] = str(Path(previous).resolve())
        if env.get("PLAYWRIGHT_CORE") and Path(env["PLAYWRIGHT_CORE"]).exists():
            env["PLAYWRIGHT_CORE"] = str(Path(env["PLAYWRIGHT_CORE"]).resolve())
    else:
        env.pop("CHROME", None)
        env.pop("PREVIOUS_HTML", None)

    checks = []

    def add(label, command, browser=False):
        checks.append((label, command, args.browser_timeout if browser else args.timeout))

    add("Node.js 22+", [node, "-e", "if (+process.versions.node.split('.')[0] < 22) process.exit(1)"])
    if args.browser:
        add("local playwright-core", [node, "-e", "require(process.env.PLAYWRIGHT_CORE || 'playwright-core')"])
    # Parse generators without running their write or apply modes.
    syntax = "import sys; from pathlib import Path; compile(Path(sys.argv[1]).read_bytes(), sys.argv[1], 'exec')"
    sources = list(ROOT.iterdir()) + list((ROOT / "tools").rglob("*"))
    for file in sorted(sources):
        name = file.relative_to(ROOT).as_posix()
        if file.suffix == ".py":
            add("syntax " + name, [*PYTHON, "-c", syntax, name])
        elif file.suffix in {".js", ".mjs", ".cjs"} and file.is_file():
            add("syntax " + name, [node, "--check", name])
    # Keep the required inventory even if a file disappears, and include new
    # root-level unit tests as they land. Browser-only scripts stay opt-in.
    extra_tests = {file.name for file in ROOT.glob("*-test.mjs")} - set(REGRESSIONS) - set(BROWSER)
    for script in (*REGRESSIONS, *sorted(extra_tests)):
        add(script, [node, script], args.browser)
    add("assets-check.mjs", [node, "assets-check.mjs"] + (["--gradle"] if args.gradle else []))
    add("in-memory lesson package", [*PYTHON, str(ROOT / "check-release.py"), "--package-only"])
    if args.apk:
        add("supplied APK assets", [*PYTHON, str(ROOT / "check-release.py"), "--package-only", str(args.apk.resolve())])
    if args.browser:
        if env.get("WEB_ZIP"):
            add("cold offline web ZIP", [node, "zip-offline-check.cjs"], True)
        if env.get("PREVIOUS_WEB_ZIP"):
            add("prior web profile upgrade", [node, "prev-release-upgrade.cjs"], True)
        for script in BROWSER:
            add(script, [node, script], True)
    if args.apk and args.gradle and args.device:
        add("Android component and picker checks",
            [*PYTHON, str(ROOT / "android-offline-assert.py"), "--apk", str(args.apk.resolve())])
    if args.apk and args.browser:
        add("Android native bridge fixture", [node, "android-bridge-check.cjs", "--apk", str(args.apk.resolve())], True)
        add("Android lessons from APK", [node, "web-android-check.cjs", "--apk", str(args.apk.resolve())], True)
    if args.device:
        probe = [*PYTHON, "device-probe.py"]
        if args.apk:
            probe.extend(["--apk", str(args.apk.resolve())])
        add("device preflight", probe)

    if not args.browser:
        print("Skipped browser suites and embedded browser cases (use --browser).")
    if not args.device:
        print("Skipped device preflight (use --device).")
    if not args.apk:
        print("Skipped existing APK comparison (use --apk FILE).")
    if args.list:
        for label, _, timeout in checks:
            print(f"{label} ({timeout}s)")
        return 0
    failures = []
    for label, command, timeout in checks:
        if not run_check(label, command, timeout, env):
            failures.append(label)
    print(f"\nPassed {len(checks) - len(failures)}/{len(checks)} selected checks.")
    if failures:
        print("Failed: " + ", ".join(failures))
    return int(bool(failures))


if __name__ == "__main__":
    try:
        if sys.argv[1:2] == ["--package-only"]:
            check_package(sys.argv[2] if len(sys.argv) > 2 else None)
        else:
            sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
