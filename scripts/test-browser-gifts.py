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
