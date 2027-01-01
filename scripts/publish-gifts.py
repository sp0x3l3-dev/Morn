"""Fold confirmed browser requests into the same live feed used by Morn."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "live"


def merge(root):
    file = root / "coins.json"
    feed = json.loads(file.read_bytes())
    gifts = feed["gifts"]
    if feed["schema"] != 1 or not isinstance(gifts, list):
        raise ValueError("Unexpected gift format")
    existing = {gift["id"]: gift for gift in gifts}
    count = 0
    for path in sorted((root / "inbox").glob("*.json")):
        if path.is_symlink() or path.stat().st_size > 1024:
            raise ValueError("Unexpected request file")
        item = json.loads(path.read_bytes())
        if not (isinstance(item, dict) and set(item) == {"id", "target", "coins"}
                and re.fullmatch("[a-f0-9]{32}", path.stem) and item["id"] == path.stem
                and isinstance(item["target"], str) and re.fullmatch("[a-f0-9]{64}", item["target"])
                and type(item["coins"]) is int and 1 <= item["coins"] <= 2147483647):
            raise ValueError("Invalid recipient, receipt ID or amount in " + path.name)
        if path.stem in existing:
            if existing[path.stem] != item:
                raise ValueError("A published receipt cannot be reassigned")
            continue
        existing[path.stem] = item
        gifts.append(item)
        count += 1
    if count:
        new = (json.dumps(feed, separators=(",", ":")) + "\n").encode()
        if len(new) > 1 << 20:
            raise ValueError("Gift list full")
        file.write_bytes(new)
    return count


if __name__ == "__main__":
    print("New gifts", merge(ROOT))
