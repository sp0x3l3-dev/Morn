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


OPTIONS = {
    "art": {"present", "coin", "heart", "star", "crown", "rocket", "gem", "cake"},
    "effect": {"fireworks", "confetti", "snow", "stars", "coins", "none"},
    "motion": {"pop", "bounce", "float", "spin", "still"},
    "font": {"bold", "arcade", "classic"},
    "border": {"simple", "neon", "ticket", "double"},
    "speed": {"slow", "normal", "fast"},
}


def validate_card(card):
    if (not isinstance(card, dict) or set(card) != set(OPTIONS) | {
            "title", "message", "sender", "background", "accent"}
            or any(not isinstance(v, str) for v in card.values())):
        raise ValueError("Unexpected card fields")
    for key, choices in OPTIONS.items():
        if card[key] not in choices:
            raise ValueError("Unknown card option")
    for key, limit in [("title", 36), ("message", 120), ("sender", 24)]:
        if len(card[key]) > limit or re.search(r"[\x00-\x1f\x7f-\x9f]", card[key]):
            raise ValueError("Invalid card text")
    if (not card["title"].strip() or any(not re.fullmatch("#[a-fA-F0-9]{6}", card[k])
                                       for k in ("accent", "background"))):
        raise ValueError("Invalid card title or colour")


def request(path, raw, adjustment=False):
    if len(raw) > 1024 or not re.fullmatch(r"[a-f0-9]{32}\.json", path.name):
        raise ValueError("Invalid receipt file")
    item = json.loads(raw)
    if not isinstance(item, dict) or item.get("id") != path.stem:
        raise ValueError("Receipt does not match filename")
    fields = {"id", "target", "coins"}
    everyone = adjustment and item.get("kind") == "everyone"
    if everyone:
        fields.update(["kind", "card"])
        validate_card(item.get("card"))
    elif adjustment:
        fields.add("kind")
        if item.get("kind") == "undo":
            fields.add("original")
        elif item.get("kind") != "remove":
            raise ValueError("Unknown coin action")
    if (set(item) != fields or not isinstance(item["target"], str)
            or not re.fullmatch("all" if everyone else "[a-f0-9]{64}", item["target"])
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
        raise ValueError("Only the repository owner can publish broadcasts or deductions")
    rows = []
    for name in names.split("\0"):
        if not re.fullmatch(r"live/adjustments/[a-f0-9]{32}\.json", name):
            raise ValueError("Invalid adjustment path")
        blob = subprocess.check_output(["git", "show", commit + ":" + name])
        rows.append(request(Path(name), blob, True))
    return rows


def encode(feed, limit=LIMIT):
    data = (json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if len(data) > limit:
        raise ValueError("Coin list full")
    return data


def merge(root, adjustments=()):
    file = root / "coins.json"
    history = root / "ledger.json"
    designs = root / "cards.json"
    catalog = json.loads(designs.read_bytes()) if designs.exists() else {"schema": 1, "cards": {}}
    if catalog.get("schema") != 1 or not isinstance(catalog.get("cards"), dict):
        raise ValueError("Unexpected card catalog")
    cards = catalog["cards"]
    original_cards = len(cards)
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
        if item["kind"] == "everyone":
            key = "event-" + item["id"]
            gift = {"id": key, "target": "all", "coins": item["coins"]}
            if key in known or key in cards:
                if known.get(key) != gift or cards.get(key) != item["card"]:
                    raise ValueError("Event ID has already been used")
                continue
            known[key] = positive[key] = gift
            entries.append(gift)
            credits.append(gift)
            cards[key] = item["card"]
            continue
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

    expected = {g["id"] for g in credits if g["target"] == "all" and g["id"].startswith("event-")}
    if set(cards) != expected:
        raise ValueError("Missing or orphaned event design")
    for card in cards.values():
        validate_card(card)
    # Publish credit, receipt and design together in a single commit.
    old_data, new_data = encode(feed), encode(ledger)
    card_data = encode(catalog, 4 * LIMIT)
    if original_cards != len(cards):
        designs.write_bytes(card_data)
    if count or original_cards != len(cards):
        file.write_bytes(old_data)
    if not history.exists() or original_size != len(entries):
        history.write_bytes(new_data)
    return count + len(entries) - before_changes


if __name__ == "__main__":
    incoming = changes(sys.argv[1], os.environ.get("GITHUB_ACTOR_ID")) if len(sys.argv) > 1 else ()
    print("New requests", merge(ROOT, incoming))
