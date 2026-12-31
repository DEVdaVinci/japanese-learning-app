"""Prepare an ephemeral checkout for the next signed Android release."""
from pathlib import Path
import re
import sys


def parse_version(value):
    if not re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", value):
        raise ValueError("Expected major.minor.patch")
    major, minor, patch = map(int, value.split("."))
    if minor >= 1000 or patch >= 1000:
        raise ValueError("Android minor and patch must fit three digits")
    return major, minor, patch


def next_version(tag, minimum):
    if not tag.startswith("v"):
        raise ValueError("Expected a release tag starting with v")
    major, minor, patch = parse_version(tag[1:])
    if patch < 999:
        candidate = (major, minor, patch + 1)
    elif minor < 999:
        candidate = (major, minor + 1, 0)
    else:
        candidate = (major + 1, 0, 0)
    return max(candidate, parse_version(minimum))


if __name__ == "__main__":
    version_file = Path("VERSION")
    minimum = version_file.read_text().strip()
    major, minor, patch = next_version(sys.argv[1], minimum)
    version = f"{major}.{minor}.{patch}"
    code = major * 1000000 + minor * 1000 + patch
    if code > 2100000000:
        sys.exit("Android version code limit exceeded")

    page = Path("index.html")
    html = page.read_text(encoding="utf-8")
    label = "Japanese Learning App · " + minimum
    if html.count(label) != 1:
        sys.exit("Expected one app footer matching VERSION")
    page.write_text(html.replace(label, "Japanese Learning App · " + version),
                    encoding="utf-8", newline="\n")
    version_file.write_text(version + "\n")
    print(f"version={version}")
    print(f"code={code}")
