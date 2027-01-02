"""Embed the tested, version-matched client artifacts. Server JARs stay separate."""
import base64
import json
from pathlib import Path
import sys
import zipfile

versions = ["1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3"]
root = Path(__file__).resolve().parents[1]
artifacts = Path(sys.argv[1])
for version in versions:
    path = artifacts / ("glow-" + version) / ("Morn-Companion-" + version + ".jar")
    raw = path.read_bytes()
    with zipfile.ZipFile(path) as jar:
        meta = json.loads(jar.read("fabric.mod.json"))
        assert meta["id"] == "morn_companion" and meta["depends"]["minecraft"] == version
        for cls in ("GlowMode", "SharedCosmetics", "Presence"):
            assert jar.read("app/morn/client/" + cls + ".class")[:4] == b"\xca\xfe\xba\xbe"
        assert len(json.loads(jar.read("assets/morn/locker.json"))) == 102
        for texture in ("peer-vidav", "peer-vidav-moon"):
            assert jar.read("assets/morn/textures/" + texture + ".png").startswith(b"\x89PNG")
    encoded = base64.b64encode(raw)
    split = 120 * ((len(encoded) + 479) // 480)
    names = (["companion", "companion-part2", "companion-part3", "companion-part4"]
             if version == "26.3" else ["companion-" + version + "-part" + str(i) for i in range(1, 5)])
    for i, name in enumerate(names):
        part = encoded[i * split:(i + 1) * split]
        (root / "src-tauri" / (name + ".b64")).write_bytes(
            b"\n".join(part[j:j + 120] for j in range(0, len(part), 120)) + b"\n")
    print("Embedded tested", version, len(raw), "bytes")
