"""In-place Morn upgrade test. Runs only on a fresh, hosted Windows CI machine."""

from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
import uuid

if sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("RUNNER_ENVIRONMENT") != "github-hosted":
    raise SystemExit("This test requires an isolated GitHub-hosted Windows runner.")

import winreg

kind = sys.argv[1]
old_hashes = {
    "exe": "2b29054c523c3743c4d786e2f5186aaa7f94ecf92471201d1a618ad03b7e92ee",
    "msi": "d5d0b4094fa9932dd3e01c32c80e57ea2a3d0d260e181a9e246e6ec781c8c4ad",
}
version = json.loads(Path("package.json").read_text())["version"]
root = Path(os.environ["LOCALAPPDATA"]) / "app.morn.launcher"
db = root / "morn.sqlite3"
tmp = Path(os.environ["RUNNER_TEMP"])
old = tmp / f"Morn-0.9.0-windows-x64.{kind}"
new = Path(f"release-assets/Morn-{version}-windows-x64.{kind}").resolve()
assert kind in old_hashes and new.is_file()
assert not db.exists(), "A previous Morn profile already exists on this runner"


def installations():
    results = []
    path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall"
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for view in (winreg.KEY_WOW64_32KEY, winreg.KEY_WOW64_64KEY):
            try:
                with winreg.OpenKey(hive, path, 0, winreg.KEY_READ | view) as parent:
                    for idx in range(winreg.QueryInfoKey(parent)[0]):
                        key = winreg.EnumKey(parent, idx)
                        try:
                            with winreg.OpenKey(parent, key) as item:
                                name = winreg.QueryValueEx(item, "DisplayName")[0]
                                if name.lower() == "morn" or name.lower().startswith("morn "):
                                    record = (str(hive), key, winreg.QueryValueEx(item, "DisplayVersion")[0])
                                    if record not in results:
                                        results.append(record)
                        except OSError:
                            continue
            except FileNotFoundError:
                continue
    return results


def install(package, upgrade=False):
    if kind == "exe":
        args = [str(package), "/P", "/UPDATE"] if upgrade else [str(package), "/S"]
    else:
        args = ["msiexec.exe", "/i", str(package), "/quiet", "/norestart"]
    result = subprocess.run(args, timeout=150)
    assert result.returncode in (0, 3010), f"Installer returned {result.returncode}"
    folders = [Path(os.environ[k]) / "Morn" for k in ("LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)")]
    found = {f / "morn.exe" for f in folders if (f / "morn.exe").is_file()}
    assert len(found) == 1, f"Expected one installed executable, got {found}"
    return found.pop()


def launch(exe, expected_count=3):
    process = subprocess.Popen([str(exe)])
    try:
        for _ in range(60):
            time.sleep(1)
            assert process.poll() is None, "Morn exited during startup"
            if not db.exists():
                continue
            try:
                with closing(sqlite3.connect(db, timeout=1)) as conn:
                    rows = conn.execute("select id, body from instances order by id").fetchall()
            except sqlite3.OperationalError:
                continue
            if len(rows) == expected_count:
                time.sleep(5)
                assert process.poll() is None, "Morn exited after opening the database"
                return rows
        raise RuntimeError("Starter instances did not initialize")
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=15)
        time.sleep(2)


assert not installations(), "A different Morn installation exists"
url = "https://github.com/sp0x3l3-dev/Morn/releases/download/preview-0.9.0-2/" + old.name
subprocess.run(["curl.exe", "--fail", "--location", "--retry", "3", "--output", str(old), url],
               check=True, timeout=100)
assert sha256(old.read_bytes()).hexdigest() == old_hashes[kind]
exe = install(old)
before = installations()
assert len(before) == 1 and before[0][2].startswith("0.9.0"), before
original = sha256(exe.read_bytes()).digest()
rows = launch(exe)
theme = json.dumps({"logo": "blush", "accent": "rose"})
with closing(sqlite3.connect(db)) as conn:
    conn.execute("insert or replace into settings(key,value) values('appearance',?)", (theme,))
    conn.commit()
# Exercise two different upgrades. EXE reproduces a four-entry library where
# only the custom PVP instance has content. MSI keeps all three used starters.
expected_archive = set()
if kind == "exe":
    expected_archive = {row[0] for row in rows}
    with closing(sqlite3.connect(db)) as conn:
        survival = next(json.loads(raw) for _, raw in rows if json.loads(raw)["name"] == "Survival")
        survival["version"] = "26.3"
        conn.execute("INSERT OR REPLACE INTO instances VALUES (?,?)", (survival["id"], json.dumps(survival)))
        own = dict(survival, id=str(uuid.uuid4()), name="PVP", version="1.21.11", lastPlayed=int(time.time()))
        conn.execute("INSERT INTO instances VALUES (?,?)", (own["id"], json.dumps(own)))
        conn.commit()
        rows = list(conn.execute("SELECT id,body FROM instances ORDER BY id"))
files = []
for instance_id, _ in rows:
    if instance_id in expected_archive:
        continue
    folder = root / "launcher" / "instances" / instance_id
    # The extra PVP row was inserted directly into SQLite, outside Morn's
    # create-instance path. Populate the same directories as a real instance.
    if kind == "exe":
        for subdir in ("mods", "saves", "resourcepacks", "shaderpacks", "config"):
            (folder / subdir).mkdir(parents=True, exist_ok=True)
    for test_file in (folder / "saves" / "Upgrade test" / "level.dat", folder / "mods" / "test.disabled"):
        test_file.parent.mkdir(exist_ok=True)
        test_file.write_bytes(instance_id.encode())
        files.append((test_file, instance_id.encode()))
print(f"Prepared Morn 0.9.0 with {len(rows)} instances, theme, world and mod test files.", flush=True)
# Exercise the latest public preview as the direct source of this update.
previous = tmp / f"Morn-0.9.4-windows-x64.{kind}"
previous_hash = {
    "exe": "4baa6dbba9a962ec73bac92ee40e2a1432d60aefa82a1ca6a425ee4403ccc89a",
    "msi": "e62d620331233673692e7ec2d70f378c718bd95d7bb31c4e837df2c5ff8ada89",
}
url = "https://github.com/sp0x3l3-dev/Morn/releases/download/preview-0.9.4-8/" + previous.name
subprocess.run(["curl.exe", "--fail", "--location", "--retry", "3", "--output", str(previous), url],
               check=True, timeout=100)
assert sha256(previous.read_bytes()).hexdigest() == previous_hash[kind]
assert install(previous, upgrade=True) == exe
middle = installations()
assert len(middle) == 1 and middle[0][2].startswith("0.9.4"), middle
assert sha256(exe.read_bytes()).digest() != original
assert launch(exe, len(rows)) == rows, "Instance data changed before the direct upgrade"
original = sha256(exe.read_bytes()).digest()
assert all(path.read_bytes() == data for path, data in files)
options = files[0][0].parents[2] / "options.txt"
video = b"renderDistance:16\r\nparticles:0\r\n"
assert not options.exists()
options.write_bytes(video)
print(f"Testing the direct {kind} upgrade from Morn 0.9.4 to {version}.", flush=True)
assert install(new, upgrade=True) == exe
assert sha256(exe.read_bytes()).digest() != original
after = installations()
assert len(after) == 1 and after[0][2].startswith(version), after
assert launch(exe, len(rows)) == rows, "Instance data changed during upgrade"
with closing(sqlite3.connect(db)) as conn:
    archived = {row[0] for row in conn.execute("SELECT id FROM archived_instances")}
    assert archived == expected_archive, "Unexpected archive membership"
    if kind == "exe":
        assert [json.loads(body)["name"] for key, body in rows if key not in archived] == ["PVP"]
        assert all((root / "launcher/instances" / key).is_dir() for key in archived)
        print("PVP is the only active instance. All three sample folders are recoverable.")
    saved = conn.execute("select value from settings where key='appearance'").fetchone()[0]
assert json.loads(saved) == json.loads(theme)
assert all(path.read_bytes() == data for path, data in files)
assert options.read_bytes() == video, "An update must not automatically lower video settings"
print(f"Verified {kind} upgrade to {version}. Same executable path, one installation and all test data retained.")
