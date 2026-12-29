"""Compile the real Morn Companion against one released Minecraft 26.x version.

This is a porting gate, not evidence of successful in-game rendering. Never
change the embedded JAR or the launcher's compatibility allowlist here.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
import zipfile
import os
import shutil

import build

MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
API_PROJECT = "P7dR8mSH"
TARGETS = ("26.1", "26.1.1", "26.1.2", "26.2", "26.3", "26.4", "26.4.1")
USER_AGENT = "sp0x3l3-dev/Morn companion compatibility checks"

def read(url, digest=None):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in {
        "piston-meta.mojang.com", "piston-data.mojang.com",
        "libraries.minecraft.net", "maven.fabricmc.net",
        "api.modrinth.com", "cdn.modrinth.com"
    }:
        raise ValueError("Unexpected dependency host: " + url)
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=90) as response:
        data = response.read()
    if digest:
        algorithm = {40: "sha1", 64: "sha256", 128: "sha512"}[len(digest)]
        if hashlib.new(algorithm, data).hexdigest() != digest:
            raise ValueError("Dependency hash mismatch: " + url)
    return data

def download(folder, url, digest, filename):
    path = folder / filename
    path.write_bytes(read(url, digest))
    return path

def extract_nested(path, folder):
    with zipfile.ZipFile(path) as package:
        for name in package.namelist():
            if name.startswith("META-INF/jars/") and name.endswith(".jar"):
                (folder / Path(name).name).write_bytes(package.read(name))

def classpath(folder, version):
    if version == "26.3":
        return build.fetch(folder)
    manifest = json.loads(read(MANIFEST))
    entry = next(v for v in manifest["versions"] if v["id"] == version and v["type"] == "release")
    metadata = json.loads(read(entry["url"], entry["sha1"]))
    libraries = [v["downloads"]["artifact"] for v in metadata["libraries"] if "artifact" in v.get("downloads", {})]
    for pos, library in enumerate([metadata["downloads"]["client"], *libraries]):
        name = Path(urlparse(library["url"]).path).name
        if "natives-" not in name:
            download(folder, library["url"], library["sha1"], f"mc-{pos}-{name}")
    for pos, (url, digest) in enumerate(build.PINNED.items()):
        if "fabric-api-" in url:
            continue
        dep = download(folder, url, digest, f"dep-{pos}.jar")
        if "fabric-loader" in url:
            extract_nested(dep, folder)
    query = urlencode({"loaders": json.dumps(["fabric"]), "game_versions": json.dumps([version])})
    versions = json.loads(read(f"https://api.modrinth.com/v2/project/{API_PROJECT}/version?{query}"))
    candidates = [v for v in versions if v["version_type"] == "release" and version in v["game_versions"] and "fabric" in v["loaders"]]
    api = max(candidates, key=lambda entry: entry["date_published"])
    file = next(f for f in api["files"] if f["primary"])
    print(f"{version}: Fabric API {api['version_number']}, SHA-512 {file['hashes']['sha512']}", flush=True)
    package = download(folder, file["url"], file["hashes"]["sha512"], "fabric-api.jar")
    extract_nested(package, folder)
    return str(folder / "*")

def sources(version):
    original = {p.name: p for p in build.HERE.glob("*.java")}
    family = "26.1" if version in {"26.1", "26.1.1", "26.1.2"} else version
    for path in (build.HERE / "ports" / family).glob("*.java"):
        if path.name not in original:
            raise ValueError("Unknown port source " + path.name)
        original[path.name] = path
    return sorted(original.values())

def smoke(folder, package, version):
    # Fabric's runtime also needs the ASM modules not used by javac.
    for module in ("asm-tree", "asm-commons", "asm-util", "asm-analysis"):
        name = f"{module}-9.10.1.jar"
        url = f"https://maven.fabricmc.net/org/ow2/asm/{module}/9.10.1/{name}"
        digest = read(url + ".sha1").decode().strip()
        download(folder, url, digest, name)
    runtime = [*folder.glob("mc-*.jar"), *folder.glob("dep-*.jar"), *folder.glob("asm-*.jar")]
    cp = os.pathsep.join(map(str, runtime))
    run = folder / "smoke"
    run.mkdir()
    mods = run / "mods"
    mods.mkdir()
    shutil.copyfile(package, mods / "morn-companion.jar")
    shutil.copyfile(folder / "fabric-api.jar", mods / "fabric-api.jar")
    tests = run / "tests"
    tests.mkdir()
    subprocess.run(["javac", "--release", "25", "-cp", cp, "-d", str(tests),
                    str(build.HERE / "test" / "Smoke.java")], check=True)
    client = next(folder.glob("mc-0-*.jar"))
    subprocess.run(["java", "-cp", cp + os.pathsep + str(tests),
                    "-Dfabric.gameJarPath=" + str(client), "-Dfabric.development=false",
                    "Smoke", "26.1" if version.startswith("26.1") else version], cwd=run, check=True)

def check(version, package=None):
    with tempfile.TemporaryDirectory(prefix="morn-compat-") as temp:
        folder = Path(temp)
        cp = classpath(folder, version)
        if package is not None:
            build.build(folder, game_version=version, cp=cp, source_files=sources(version), output=package)
            if version != "26.3":
                smoke(folder, package, version)
            return
        classes = folder / "classes"
        classes.mkdir()
        subprocess.run(["javac", "-proc:none", "--release", "25", "-encoding", "UTF-8",
                        "-Xmaxerrs", "200", "-cp", cp, "-d", str(classes),
                        *map(str, sources(version))], check=True)
        model = subprocess.check_output(["javap", "-classpath", cp, "-s",
                                         "net.minecraft.client.model.player.PlayerModel"], text=True)
        if "setupAnim(net.minecraft.client.renderer.entity.state.AvatarRenderState)" not in model:
            raise RuntimeError("PlayerModel emote mixin target differs")
        print(f"Compiled Morn Companion for {version}; runtime/rendering testing still required.", flush=True)

if __name__ == "__main__":
    if len(sys.argv) not in (2, 4) or sys.argv[1] not in TARGETS or (len(sys.argv)==4 and sys.argv[2] != "--package"):
        raise SystemExit("Choose a target: " + ", ".join(TARGETS))
    check(sys.argv[1], Path(sys.argv[3]).resolve() if len(sys.argv)==4 else None)
