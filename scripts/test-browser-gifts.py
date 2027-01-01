import json
import runpy
import tempfile
from pathlib import Path

merge = runpy.run_path(str(Path(__file__).with_name("publish-gifts.py")))["merge"]
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    inbox = root / "inbox"
    inbox.mkdir()
    feed = root / "coins.json"
    event = {"id":"new-year-2027", "target":"all", "coins":50}
    feed.write_text(json.dumps({"schema":1,"gifts":[event]}))
    def request(index, target="c"*64, amount=17):
        data = {"id": f"{index:032x}", "target":target, "coins":amount}
        (inbox / (data["id"]+".json")).write_text(json.dumps(data))
        return data
    first = request(1)
    second = request(2)
    assert merge(root) == 2
    assert merge(root) == 0
    before = feed.read_bytes()
    assert json.loads(before)["gifts"] == [event, first, second]
    for args in [(3,"all"), (3,"a"*64,0), (3,"b"*64,1.3), (3,"x"*64,1), (1,"d"*64)]:
        request(*args)
        try:
            merge(root)
        except ValueError:
            assert feed.read_bytes() == before
        else:
            raise AssertionError("Bad receipt accepted")
        (inbox / (f"{args[0]:032x}"+".json")).unlink()
print("Validated individual grants, concurrent drafts, duplicate IDs and invalid input.")

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    credits = root / "coins.json"
    ledger = root / "ledger.json"
    gift = {"id":"a"*32, "target":"c"*64, "coins":37}
    credits.write_text(json.dumps({"schema":1, "gifts":[event,gift]}))
    old = credits.read_bytes()
    undo = dict(gift, id="b"*32, kind="undo", original=gift["id"])
    take = dict(gift, id="d"*32, kind="remove", coins=85)
    assert merge(root, [undo,take]) == 2
    assert merge(root, [undo,take]) == 0
    assert credits.read_bytes() == old
    assert json.loads(ledger.read_bytes())["gifts"] == [event,gift,undo,take]
    before = ledger.read_bytes()
    another = dict(undo, id="e"*32)
    for invalid in (another, dict(another, original=event["id"]), dict(another, original="missing"),
                    dict(take, id="f"*32, coins=0), dict(take, id="f"*32, target="all"),
                    dict(take, id="f"*32, coins=-1), dict(take, id="f"*32, coins=True),
                    dict(another, kind="remove"), dict(another, kind="other")):
        try:
            merge(root, [invalid])
        except ValueError:
            assert ledger.read_bytes() == before and credits.read_bytes() == old
        else:
            raise AssertionError("Unsafe adjustment accepted")
    later = dict(gift, id="8"*32)
    credits.write_text(json.dumps({"schema":1, "gifts":[event,gift,later]}))
    merge(root)
    assert json.loads(ledger.read_bytes())["gifts"][-1] == later
    for bad in [dict(another, original=later["id"], coins=3),
                dict(another, original=later["id"], target="d"*64)]:
        try:
            merge(root, [bad])
        except ValueError:
            pass
        else:
            raise AssertionError("Altered gift accepted")
print("Validated deductions, original receipts, repeated undo, old clients and manual credits.")

from unittest.mock import patch
changes = runpy.run_path(str(Path(__file__).with_name("publish-gifts.py")))["changes"]
record = ("live/adjustments/" + undo["id"] + ".json\0").encode()
with patch("subprocess.check_output", return_value=record):
    try:
        changes("a"*40, "some-other-writer")
    except ValueError:
        pass
    else:
        raise AssertionError("Non-owner request accepted")
with patch("subprocess.check_output", side_effect=[record, json.dumps(undo).encode()]):
    assert changes("a"*40,"280803293") == [undo]
print("Validated owner-only publication from the exact GitHub event.")

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    feed = root / "coins.json"
    feed.write_text(json.dumps({"schema": 1, "gifts": [event]}))
    design = {"title":"Happy New Year!", "message":"Welcome to 2027, {player}!", "sender":"Morn",
              "background":"#150f35", "accent":"#ffbd31", "art":"crown", "effect":"fireworks",
              "speed":"fast", "font":"bold", "motion":"pop", "border":"neon"}
    everyone = {"id":"9"*32, "kind":"everyone", "target":"all", "coins":24, "card":design}
    assert merge(root, [everyone]) == 1
    assert merge(root, [everyone]) == 0
    event_id = "event-" + everyone["id"]
    issued = {"id":event_id, "target":"all", "coins":24}
    assert json.loads(feed.read_bytes())["gifts"] == [event, issued]
    assert json.loads((root/"ledger.json").read_bytes())["gifts"] == [event, issued]
    assert json.loads((root/"cards.json").read_bytes())["cards"] == {event_id:design}
    before = {f.name: f.read_bytes() for f in root.iterdir()}
    for bad in [
        dict(everyone, coins=18), dict(everyone, card=dict(design, sender="Edited")),
        dict(everyone, id="0"*32, target="b"*64), dict(everyone, id="0"*32, coins=-4),
        dict(everyone, id="0"*32, kind="undo"), dict(everyone, id="0"*32, kind="remove"),
        *[dict(everyone, id="0"*32, card=dict(design, **fields)) for fields in [
            {"art":"https://example.org/picture"}, {"title":" "}, {"message":"a"*121},
            {"effect":"other"}, {"background":"url(external)"}, {"coins":20}, {"sender":"a\nb"}]]
    ]:
        try:
            merge(root, [bad])
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid event or edited receipt accepted")
        assert before == {f.name: f.read_bytes() for f in root.iterdir()}
print("Validated card content, old launcher compatibility and one broadcast per receipt.")
