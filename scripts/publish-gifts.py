"""Publish validated owner requests. Older launchers only read positive credits."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "live"
OWNER_ID = "280803293"
LIMIT = 1 << 20


def request(path, raw, adjustment=False):
    if len(raw) > 1024 or not re.fullmatch(r"[a-f0-9]{32}\.json", path.name):
        raise ValueError("Invalid receipt file")
    item = json.loads(raw)
    if not isinstance(item, dict) or item.get("id") != path.stem:
        raise ValueError("Receipt does not match filename")
    fields = {"id", "target", "coins"}
    if adjustment:
        fields.add("kind")
        if item.get("kind") == "undo":
            fields.add("original")
        elif item.get("kind") != "remove":
            raise ValueError("Unknown coin action")
    if (set(item) != fields or not isinstance(item["target"], str)
            or not re.fullmatch("[a-f0-9]{64}", item["target"])
            or type(item["coins"]) is not int or not 1 <= item["coins"] <= 2147483647):
        raise ValueError("Invalid recipient, receipt or amount")
    return item


def changes(commit, actor):
    # Read only new requests from this exact owner push. An unapproved file
    # cannot become eligible later when somebody commits an unrelated gift.
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Invalid event commit")
    names = subprocess.check_output([
        "git", "diff", "--name-only", "--diff-filter=A", "-z", commit + "^1", commit,
        "--", "live/adjustments/*.json",
    ]).decode().strip("\0")
    if not names:
        return []
    if actor != OWNER_ID:
        raise ValueError("Only the repository owner can publish coin deductions")
    rows = []
    for name in names.split("\0"):
        if not re.fullmatch(r"live/adjustments/[a-f0-9]{32}\.json", name):
            raise ValueError("Invalid adjustment path")
        blob = subprocess.check_output(["git", "show", commit + ":" + name])
        rows.append(request(Path(name), blob, True))
    return rows


def encode(feed):
    data = (json.dumps(feed, separators=(",", ":")) + "\n").encode()
    if len(data) > LIMIT:
        raise ValueError("Coin list full")
    return data


def merge(root, adjustments=()):
    file = root / "coins.json"
    history = root / "ledger.json"
    feed = json.loads(file.read_bytes())
    ledger = json.loads(history.read_bytes()) if history.exists() else {"schema": 2, "gifts": []}
    if (feed.get("schema") != 1 or ledger.get("schema") != 2
            or not isinstance(feed.get("gifts"), list) or not isinstance(ledger.get("gifts"), list)):
        raise ValueError("Unexpected coin format")
    credits = feed["gifts"]
    entries = ledger["gifts"]
    original_size = len(entries)
    known = {entry["id"]: entry for entry in entries}
    positive = {g["id"]: g for g in credits}
    if len(known) != len(entries) or len(positive) != len(credits):
        raise ValueError("Duplicate receipt")
    for entry in entries:
        if "kind" not in entry and positive.get(entry["id"]) != entry:
            raise ValueError("Published credits are permanent. Use Undo gift.")
    # Includes credits appended by the standalone sender and public events.
    for gift in credits:
        if not (set(gift) == {"id", "target", "coins"}
                and re.fullmatch("[a-z0-9-]{1,64}", gift["id"])
                and (gift["target"] == "all" or re.fullmatch("[a-f0-9]{64}", gift["target"]))
                and type(gift["coins"]) is int and 1 <= gift["coins"] <= 2147483647):
            raise ValueError("Invalid credit")
        if gift["id"] not in known:
            entries.append(gift)
            known[gift["id"]] = gift
        elif known[gift["id"]] != gift:
            raise ValueError("Receipt mismatch")

    count = 0
    for path in sorted((root / "inbox").glob("*.json")):
        if path.is_symlink() or path.stat().st_size > 1024:
            raise ValueError("Unexpected request file")
        item = request(path, path.read_bytes())
        if item["id"] in known:
            if known[item["id"]] != item:
                raise ValueError("A published receipt cannot be reassigned")
            continue
        known[item["id"]] = positive[item["id"]] = item
        credits.append(item)
        entries.append(item)
        count += 1

    before_changes = len(entries)
    undone = {e["original"] for e in entries if e.get("kind") == "undo"}
    for item in adjustments:
        request(Path(item["id"] + ".json"), encode(item), True)
        if item["id"] in known:
            if known[item["id"]] != item:
                raise ValueError("Receipt mismatch")
            continue
        if item["kind"] == "undo":
            ref = item["original"]
            gift = positive.get(ref)
            if (not gift or ref in undone or gift["target"] != item["target"]
                    or gift["coins"] != item["coins"]):
                raise ValueError("Unknown, mismatched or already reversed gift")
            undone.add(ref)
        known[item["id"]] = item
        entries.append(item)

    # Validate both complete documents before changing either in the checkout.
    old_data, new_data = encode(feed), encode(ledger)
    if count:
        file.write_bytes(old_data)
    if not history.exists() or original_size != len(entries):
        history.write_bytes(new_data)
    return count + len(entries) - before_changes


if __name__ == "__main__":
    incoming = changes(sys.argv[1], os.environ.get("GITHUB_ACTOR_ID")) if len(sys.argv) > 1 else ()
    print("New requests", merge(ROOT, incoming))
