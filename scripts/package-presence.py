"""Make a server-only relay from the exact classes used in a tested client."""
import base64
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile

game = sys.argv[1]
assert game in ("1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3")
source = Path(f"client-{game}.jar")
if "--from-launcher" in sys.argv:
    stem = "companion" if game == "26.3" else f"companion-{game}"
    paths = [Path("src-tauri") / (stem + ("" if i == 1 and game == "26.3" else f"-part{i}") + ".b64")
             for i in range(1, 5)]
    source = io.BytesIO(base64.b64decode(b"".join(path.read_bytes() for path in paths)))
with ZipFile(source) as client:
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
