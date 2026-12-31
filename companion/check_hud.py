"""Test the 26.3 hotbar with each reported rendering mod and with both together.

Only for the smoke test. No downloaded test mod is packaged or distributed.
"""
import json
import re

from check_versions import download, read, smoke

# Modrinth project and version IDs. Use the Fabric builds for Minecraft 26.3.
VERSIONS = {
    "zoomify": ("w7ThoJFB", "TmQ26dl5"),
    "dynamic_fps": ("LQ3K71Q1", "czyFT0J7"),
    "yacl": ("1eAoo2KR", "GAdyZJj9"),
    "kotlin": ("Ha28R6CL", "5gm6MHc3"),
}


def fetch_mod(folder, key):
    project, version = VERSIONS[key]
    meta = json.loads(read(f"https://api.modrinth.com/v2/version/{version}"))
    if (meta["id"] != version or meta["project_id"] != project or
            "fabric" not in meta["loaders"] or "26.3" not in meta["game_versions"]):
        raise ValueError(f"Unexpected Minecraft 26.3 test dependency: {key}")
    file, = (f for f in meta["files"] if f["primary"])
    url = file["url"]
    digest = file["hashes"]["sha512"]
    if (not url.startswith(f"https://cdn.modrinth.com/data/{project}/versions/{version}/")
            or not url.endswith(".jar") or not re.fullmatch("[0-9a-f]{128}", digest)):
        raise ValueError(f"Invalid test artifact: {key}")
    print(f"{key} {meta['version_number']} {url} {digest}", flush=True)
    return download(folder, url, digest, f"{key}.jar")


def verify(folder, package):
    cache = folder / "test-mods"
    cache.mkdir()
    mods = {key: fetch_mod(cache, key) for key in VERSIONS}
    zoom = ("zoomify", "yacl", "kotlin")
    fps = ("dynamic_fps",)
    for keys in (fps, zoom, zoom + fps):
        print("Testing Minecraft 26.3 with", *keys, flush=True)
        smoke(folder, package, "26.3", {key: mods[key] for key in keys})
