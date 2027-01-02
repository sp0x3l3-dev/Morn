"""Use the existing Morn Companion's owned assets, not 26.x bytecode."""
from pathlib import Path
import base64, io, json, sys, zipfile
root = Path(__file__).resolve().parents[2]
dest = Path(sys.argv[1])
parts = ["companion", "companion-part2", "companion-part3", "companion-part4"]
raw = base64.b64decode(b"".join((root / "src-tauri" / (part + ".b64")).read_bytes() for part in parts))
with zipfile.ZipFile(io.BytesIO(raw)) as src:
    for entry in src.namelist():
        if (entry.startswith("assets/morn/") and not entry.endswith("/")
                and not any(part in entry for part in ("emote", "/sounds", "forms.bin"))
                and not ("/licensed/" in entry and not entry.endswith("/goldfish.json"))
                and not ("licensed_thumb_" in entry and not entry.endswith("_36.png"))):
            path = dest / entry
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(src.read(entry))
    mod = json.loads(src.read("fabric.mod.json"))
    mod["version"] = "0.9.46-12111"
    mod["depends"].update(minecraft="1.21.11", fabricloader=">=0.18.4", java=">=21")
    mixins = json.loads(src.read("morn.mixins.json"))
    mixins["compatibilityLevel"] = "JAVA_21"
    mixins["client"] = [name for name in mixins["client"] if name not in ("EmoteModelMixin", "TextureMixin", "HudMixin", "ButtonMixin")]
    if "WingsMixin" not in mixins["client"]:
        mixins["client"].append("WingsMixin")
    if "CapeMixin" not in mixins["client"]:
        mixins["client"].append("CapeMixin")
    dest.mkdir(parents=True, exist_ok=True)
    for name, data in [("fabric.mod.json", mod), ("morn.mixins.json", mixins)]:
        (dest / name).write_text(json.dumps(data, indent=2), encoding="utf-8")

for name,source in [("peer-vidav","vidavafk"),("peer-vidav-moon","vidavafk-moon")]:
    (dest/"assets/morn/textures"/(name+".png")).write_bytes((root/"src/art"/(source+".png")).read_bytes())

catalog = dest / "assets/morn/locker.json"
catalog.write_bytes((root / "companion/locker.json").read_bytes())
models = dest / "assets/morn/licensed-items.json"
model_data = json.loads((root / "companion/licensed-items.json").read_bytes())
model_data["36"].pop("thumb")
models.write_text(json.dumps({"36": model_data["36"]}), encoding="utf-8")
lang = dest / "assets/morn/lang/en_us.json"
labels = json.loads(lang.read_text(encoding="utf-8"))
labels["key.category.morn.controls"] = "Morn"
labels.pop("key.morn.emotes", None)
lang.write_text(json.dumps(labels, indent=2), encoding="utf-8")
