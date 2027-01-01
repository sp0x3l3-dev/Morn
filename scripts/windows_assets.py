"""Bind two independent scans to the Windows packages used later in this run."""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

# Hold the reported installer until the vendor reviews are resolved.
HELD = frozenset({"8f866ac9e1b2cbcccff43c049af70903340cb5353b247d4ace16de78e55002a5"})


def fingerprint(folder, version):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Invalid version")
    expected = [f"Morn-{version}-windows-x64.{ext}" for ext in ("exe", "msi")]
    found = sorted(p.name for p in folder.iterdir() if p.suffix.lower() in (".exe", ".msi"))
    if found != expected:
        raise ValueError("Expected the matching Windows EXE and MSI")
    manifest = hashlib.sha256()
    for name in expected:
        path = folder / name
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError("Missing, empty or linked installer")
        hasher = hashlib.sha256()
        with path.open("rb") as stream:
            for part in iter(lambda: stream.read(1024 * 1024), b""):
                hasher.update(part)
        digest = hasher.hexdigest()
        if digest in HELD:
            raise ValueError("Reported installer is held for vendor review")
        print(digest, name)
        manifest.update(f"{digest}  {name}\n".encode("ascii"))
    return manifest.hexdigest()


def verify(actual, defender, clam):
    if not actual or actual != defender or actual != clam:
        raise ValueError("Windows packages do not match both antivirus checks")


def main():
    version = json.loads(Path("package.json").read_text(encoding="utf-8"))["version"]
    digest = fingerprint(Path("release-assets"), version)
    if sys.argv[1:] in (["before"], ["record"]):
        if sys.argv[1:] == ["record"] and digest != os.getenv("BEFORE_DIGEST"):
            raise ValueError("Windows packages changed during scanning")
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print(f"digest={digest}", file=output)
    elif sys.argv[1:] == ["verify"]:
        verify(digest, os.getenv("DEFENDER_DIGEST"), os.getenv("CLAM_DIGEST"))
    else:
        raise SystemExit("Expected before, record or verify")


if __name__ == "__main__":
    main()
