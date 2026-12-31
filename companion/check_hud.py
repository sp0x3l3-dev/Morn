"""Test the Fabric 26.3 hotbar with each reported rendering mod and with both.

The JARs stay in a temporary test directory outside the packaged Companion.
"""
from check_versions import download, smoke

# Modrinth Fabric releases with SHA-512 checksums from the version metadata.
PINNED = {
    "zoomify": (
        "https://cdn.modrinth.com/data/w7ThoJFB/versions/TmQ26dl5/zoomify-2.17.2%2Bmc26.3-universal.jar",
        "5565307333e60c837a0fce541833a6c424f5f1f26115dafb7a035d4ba6d74ef56c9b3230b8511b04f70ce3b8148ec31fd444f58762cb618673f6412ec4775c2d",
    ),
    "dynamic_fps": (
        "https://cdn.modrinth.com/data/LQ3K71Q1/versions/czyFT0J7/dynamic-fps-3.11.11%2Bminecraft-26.3.0-fabric.jar",
        "5f4c2ad222475af55b0607c866b0f71bb9cb5d6a1f374245f068b7e35ba29296ca4a78e45c885472e7d598144e01d673475d3aa1e297ad675f22f7235172a43b",
    ),
    "yacl": (
        "https://cdn.modrinth.com/data/1eAoo2KR/versions/GAdyZJj9/yet_another_config_lib_v3-3.9.12%2B26.3-fabric.jar",
        "1972859c87846bccbb40cd5c13ca82ffd4542d403b22cac49c073ce8dceebbf7e0b100cb2531170fa1c00b887d0559603bc253321e80e54488a40772bb2eef2d",
    ),
    "kotlin": (
        "https://cdn.modrinth.com/data/Ha28R6CL/versions/5gm6MHc3/fabric-language-kotlin-1.14.4%2Bkotlin.2.5.0.jar",
        "abba59557a24f1a8d01d5d34106bea4ab3af5e20a3329ca09ec838247105eacdcadf8c6bbf8c94a7849623df6b28efab17dd6fbe3729a57c83af982db6e9aac7",
    ),
}


def verify(folder, package):
    cache = folder / "test-mods"
    cache.mkdir()
    mods = {key: download(cache, url, digest, f"{key}.jar")
            for key, (url, digest) in PINNED.items()}
    zoom = ("zoomify", "yacl", "kotlin")
    fps = ("dynamic_fps",)
    for keys in (fps, zoom, zoom + fps):
        print("Testing Minecraft 26.3 with", *keys, flush=True)
        smoke(folder, package, "26.3", {key: mods[key] for key in keys})
