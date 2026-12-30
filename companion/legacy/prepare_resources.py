"""Use the existing Morn Companion's owned assets, not 26.x bytecode."""
from pathlib import Path
import base64, io, json, sys, zipfile
root = Path(__file__).resolve().parents[2]
dest = Path(sys.argv[1])
parts = ["companion", "companion-part2", "companion-part3", "companion-part4"]
raw = base64.b64decode(b"".join((root / "src-tauri" / (part + ".b64")).read_bytes() for part in parts))
with zipfile.ZipFile(io.BytesIO(raw)) as src:
    for entry in src.namelist():
        if entry.startswith("assets/morn/") and not entry.endswith("/"):
            path = dest / entry
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(src.read(entry))
    mod = json.loads(src.read("fabric.mod.json"))
    mod["version"] = "0.9.27-12111"
    mod["depends"].update(minecraft="1.21.11", fabricloader=">=0.18.4", java=">=21")
    mixins = json.loads(src.read("morn.mixins.json"))
    mixins["compatibilityLevel"] = "JAVA_21"
    dest.mkdir(parents=True, exist_ok=True)
    for name, data in [("fabric.mod.json", mod), ("morn.mixins.json", mixins)]:
        (dest / name).write_text(json.dumps(data, indent=2), encoding="utf-8")

lang = dest / "assets/morn/lang/en_us.json"
labels = json.loads(lang.read_text(encoding="utf-8"))
labels["key.category.morn.controls"] = "Morn"
lang.write_text(json.dumps(labels, indent=2), encoding="utf-8")
