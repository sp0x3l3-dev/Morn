import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import windows_assets as checks


class WindowsChecks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.exe = self.root / "Morn-1.2.3-windows-x64.exe"
        self.msi = self.exe.with_suffix(".msi")
        self.exe.write_bytes(b"test exe")
        self.msi.write_bytes(b"test msi")

    def digest(self):
        return checks.fingerprint(self.root, "1.2.3")

    def test_requires_both_scans_and_exact_bytes(self):
        original = self.digest()
        checks.verify(original, original, original)
        for bad in (None, "", "x" * 64):
            self.assertRaises(ValueError, checks.verify, original, bad, original)
            self.assertRaises(ValueError, checks.verify, original, original, bad)
        for path in (self.exe, self.msi):
            old = path.read_bytes()
            path.write_bytes(b"replaced")
            self.assertRaises(ValueError, checks.verify, self.digest(), original, original)
            path.write_bytes(old)

    def test_scan_output_requires_unchanged_packages(self):
        output = self.root / "output"
        with patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}, clear=True), \
                patch.object(checks, "Path", wraps=Path) as path, \
                patch.object(sys, "argv", ["windows_assets.py", "before"]):
            path.side_effect = lambda p: self.root if p == "release-assets" else self.root / p
            (self.root / "package.json").write_text('{"version":"1.2.3"}')
            checks.main()
            line = output.read_text().strip()
            self.assertEqual(line, "digest=" + self.digest())
            sys.argv[-1] = "record"
            self.assertRaises(ValueError, checks.main)
            os.environ["BEFORE_DIGEST"] = self.digest()
            checks.main()
            self.exe.write_bytes(b"changed during scan")
            self.assertRaises(ValueError, checks.main)
            self.assertEqual(output.read_text().splitlines(), [line, line])

    def test_extra_missing_empty_and_wrong_version(self):
        self.assertRaises(ValueError, checks.fingerprint, self.root, "2.0.1")
        extra = self.root / "other.EXE"
        extra.write_bytes(b"extra")
        self.assertRaises(ValueError, self.digest)
        extra.unlink()
        self.msi.write_bytes(b"")
        self.assertRaises(ValueError, self.digest)
        self.msi.unlink()
        self.assertRaises(ValueError, self.digest)

    def test_held_hash_cannot_be_renamed_or_recorded(self):
        with patch.object(checks, "HELD", {checks.hashlib.sha256(self.exe.read_bytes()).hexdigest()}):
            self.assertRaisesRegex(ValueError, "held", self.digest)
            self.msi.write_bytes(self.exe.read_bytes())
            self.exe.write_bytes(b"different")
            self.assertRaisesRegex(ValueError, "held", self.digest)


if __name__ == "__main__":
    unittest.main()
