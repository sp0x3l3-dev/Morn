"""Make a server-only relay from the exact classes used in a tested client."""
import base64
import json
from pathlib import Path
import sys
from zipfile import ZipFile

game = sys.argv[1]
jar = Path(f"client-{game}.jar")
with ZipFile(jar) as client:
    meta = json.loads(client.read("fabric.mod.json"))
    assert meta["id"] == "morn_companion" and meta["depends"]["minecraft"] == game
    assert "app/morn/client/Outfits.class" in client.namelist()
    assert "app/morn/client/PresenceLooks.class" in client.namelist()
    assert "app/morn/client/PresenceRoom.class" in client.namelist()
    assert "app/morn/client/OutfitRenderer.class" in client.namelist()
    assert not any(name.endswith(("/HudMixin.class", "/ButtonMixin.class")) for name in client.namelist())
    relay = dict(schemaVersion=1, id="morn_presence", name="Morn Presence", environment="server",
                 version=meta["version"], license="GPL-3.0-only", depends=meta["depends"],
                 entrypoints={"main": ["app.morn.client.Presence"]})
    with ZipFile(f"Morn-Presence-{game}.jar", "w") as out:
        out.writestr("fabric.mod.json", json.dumps(relay))
        for entry in client.namelist():
            if entry.startswith("app/morn/client/Presence") and entry.endswith(".class"):
                out.writestr(entry, client.read(entry))

if "--embed" in sys.argv:
    raw = base64.b64encode(jar.read_bytes())
    size = 120 * ((len(raw) + 479) // 480)
    stem = "companion" if game == "26.3" else f"companion-{game}"
    for i in range(4):
        part = raw[size*i:size*(i+1)]
        suffix = "" if game == "26.3" and i == 0 else f"-part{i+1}"
        Path(f"src-tauri/{stem}{suffix}.b64").write_bytes(
            b"".join(part[j:j+120]+b"\n" for j in range(0, len(part), 120)))
