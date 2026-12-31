"""Prepare the data file for Morn's live Locker. No app build, token or upload."""
import argparse
import base64
import json
import struct
import uuid
from pathlib import Path

CATALOG = Path(__file__).resolve().parents[1] / "live" / "catalog.json"
RESERVED = "ff13ad04-d275-562d-9831-416b09745f2b"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def b64(text):
    return base64.b64decode(text, validate=True)


def title(name):
    require(name.strip() and len(name) <= 48 and name.isprintable(), "Use 1–48 printable characters")


def validate_model(model):
    require(set(model) == {"parts", "fps"} and type(model["fps"]) is int
            and 1 <= model["fps"] <= 60 and 1 <= len(model["parts"]) <= 32, "Check pet FPS and parts")
    total = 0
    for part in model["parts"]:
        require(set(part) == {"name", "light", "faces", "data", "track"}
                and type(part["light"]) is bool, "Unexpected pet fields")
        title(part["name"])
        data, faces, track = (b64(part[k]) for k in ("data", "faces", "track"))
        total += len(faces) // 8
        require(12 <= len(data) <= 16384*12 and len(data) % 12 == 0 and
                24 <= len(track) <= 600*24 and len(track) % 24 == 0 and
                faces and len(faces) % 8 == 0 and total <= 12000 and
                all(i < len(data)//12 for i, in struct.iter_unpack("<H", faces)), "Invalid mesh or track")


def validate(feed, data):
    require(set(feed) == {"schema", "items"} and feed["schema"] == 1 and
            len(feed["items"]) <= 32 and len(data) <= 4 << 20, "Use schema 1, at most 32 items and 4 MiB")
    ids = {RESERVED}
    for item in feed["items"]:
        fields = {"id", "name", "image", "creator"}
        require(set(item) in (fields, fields | {"model"}) and type(item["creator"]) is bool, "Unexpected fields")
        title(item["name"])
        uid = uuid.UUID(item["id"])
        require(uid.version == 5 and str(uid) == item["id"] and item["id"] not in ids, "Duplicate or reserved ID")
        ids.add(item["id"])
        image = b64(item["image"])
        require(len(image) <= 2 << 20 and image.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
                and image.endswith(b"IEND\xaeB\x60\x82"), "Expected a PNG up to 2 MiB")
        size = struct.unpack(">II", image[16:24])
        if "model" in item:
            require(size == (128, 128), "Head pets need a 128×128 thumbnail")
            validate_model(item["model"])
        else:
            require(size in ((80,128), (80,2048)), "Cloaks need an 80×128 image or 16 stacked frames")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["add","replace","remove","check"])
    cli.add_argument("image", nargs="?", type=Path)
    cli.add_argument("--name")
    cli.add_argument("--id")
    cli.add_argument("--creator", action="store_true")
    cli.add_argument("--pet", type=Path, help="Morn head pet JSON. Use its 128×128 PNG as the image.")
    args = cli.parse_args()
    raw = CATALOG.read_bytes()
    feed = json.loads(raw)
    validate(feed, raw)
    items = feed["items"]
    if args.action == "check":
        for item in items:
            print(item["id"], item["name"])
        return
    if args.action != "add":
        index = next((i for i, item in enumerate(items) if item["id"] == args.id), None)
        require(index is not None, "Supply an existing --id from check")
        prior = items.pop(index)
    if args.action in ("add", "replace"):
        require(args.image and args.name, "Provide an image and --name")
        if args.action == "replace":
            require(bool(args.pet) == ("model" in prior), "Changing item type needs a new ID")
        if args.image.suffix.lower() == ".morncloak":
            design = json.loads(args.image.read_bytes())
            require(design["schema"] == 1 and not args.pet, "Invalid cloak")
            image = design["atlas"]
        else:
            image = base64.b64encode(args.image.read_bytes()).decode("ascii")
        uid = args.id if args.action == "replace" else str(uuid.uuid5(uuid.NAMESPACE_URL, "morn:" + str(uuid.uuid4())))
        item = dict(id=uid, name=args.name, creator=args.creator, image=image)
        if args.pet:
            item["model"] = json.loads(args.pet.read_bytes())
        items.append(item)
    data = (json.dumps(feed, indent=2, ensure_ascii=False) + "\n").encode()
    validate(feed, data)
    CATALOG.write_bytes(data)
    print("Review and commit live/catalog.json to main to publish.")


if __name__ == "__main__":
    main()
