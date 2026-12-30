"""Rebuild the opt-in Fabric 26.3 client with JDK 25, Python 3.11 and Node 24.
Run python3 companion/build.py --fetch to verify and compile against upstream
dependencies in a temporary directory. Alternatively use an existing CLASSPATH.
Includes attributed CC0 cosmetic meshes; see THIRD-PARTY-COSMETICS.md.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
from urllib.request import Request, urlopen
import zipfile
import zlib

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
VERSION = "0.9.22"
PINNED = {
    "https://maven.fabricmc.net/org/ow2/asm/asm/9.10.1/asm-9.10.1.jar": "ed825d10ab1399c8c0cb669e688cf0c8c82629b4c8399b58352b68e92ca10fcb",
    "https://maven.fabricmc.net/net/fabricmc/sponge-mixin/0.17.5+mixin.0.8.7/sponge-mixin-0.17.5+mixin.0.8.7.jar": "03f0065023bfc3045d71bfb99872451d9ad5a0800a5a0dac34ab8c7d5c134f5d",
    "https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar": "d0c5a082e07410aaff9de7ab196aa6b4236002870f9ba3ad5c1260fcce5110ad",
    "https://cdn.modrinth.com/data/P7dR8mSH/versions/uim1dISX/fabric-api-0.170.0%2B26.3.jar": "b09d2387498d66f1abaf68a88ad7d26e9f59d2a3eb75e6f7c4cd25b4972ce63b",
}

def fetch(path):
    def get(url, digest):
        with urlopen(Request(url, headers={"User-Agent":"sp0x3l3-dev/Morn companion build"}), timeout=90) as r:
            data = r.read()
        if hashlib.new("sha1" if len(digest)==40 else "sha256",data).hexdigest()!=digest:
            raise ValueError("Unexpected artifact: "+url)
        return data
    sha = "8a56e718e635b6285e362744be29149f3402cc6c"
    meta = json.loads(get(f"https://piston-meta.mojang.com/v1/packages/{sha}/26.3.json",sha))
    libraries = [x["downloads"]["artifact"] for x in meta["libraries"]]
    for lib in [meta["downloads"]["client"],*libraries]:
        name = lib["url"].split("/")[-1]
        if "natives-" not in name:
            (path/name).write_bytes(get(lib["url"],lib["sha1"]))
    for i,(url,digest) in enumerate(PINNED.items()):
        jar = path/f"dep{i}.jar"
        jar.write_bytes(get(url,digest))
        if "fabric-api-" in url or "fabric-loader" in url:
            with zipfile.ZipFile(jar) as bundle:
                for entry in bundle.namelist():
                    if entry.startswith("META-INF/jars/") and entry.endswith(".jar"):
                        (path/Path(entry).name).write_bytes(bundle.read(entry))
    return str(path/"*")

def mesh():
    script = "import {forms} from './src/lib/forms.ts'; process.stdout.write(JSON.stringify(forms))"
    shapes = json.loads(subprocess.check_output(["node","--experimental-strip-types","--input-type=module",
                                                   "-e",script],cwd=ROOT))
    data = bytearray()
    def point(v):
        return struct.pack(">hhh", *(round(c*1000) for c in v))
    for key in ["ears","halo","horns","dusk","frost"]:
        item = shapes[key]
        points,faces = {},bytearray()
        data.extend(point(item["root"]))
        for tint,*vertices in item["faces"]:
            ids = [points.setdefault(point(v),len(points)) for v in vertices]
            faces.extend(struct.pack(">b4H",round(max(-1,min(1,tint))*127),*ids))
        data.extend(struct.pack(">H",len(points)))
        data.extend(b"".join(points))
        data.extend(struct.pack(">H",len(item["faces"])))
        data.extend(faces)
    return bytes(data)

def white():
    def chunk(tag,value):
        return struct.pack(">I",len(value))+tag+value+struct.pack(">I",zlib.crc32(tag+value))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",2,2,8,6,0,0,0))+
            chunk(b"IDAT",zlib.compress((b"\0"+b"\xff"*8)*2))+chunk(b"IEND",b""))

def build(path, game_version="26.3", cp=None, source_files=None, output=None):
    classes=path/"classes"
    classes.mkdir()
    if cp is None:
        cp=fetch(path) if "--fetch" in sys.argv else os.environ["CLASSPATH"]
    if source_files is None:
        source_files=sorted(HERE.glob("*.java"))
    model = subprocess.check_output(["javap","-classpath",cp,"-s","net.minecraft.client.model.player.PlayerModel"],text=True)
    if "setupAnim(net.minecraft.client.renderer.entity.state.AvatarRenderState)" not in model:
        raise RuntimeError("PlayerModel no longer declares the emote injection target")
    subprocess.run(["javac","-proc:none","--release","25","-encoding","UTF-8","-g:none","-cp",cp,
                    "-d",str(classes),*map(str,source_files)],check=True)
    files={p.relative_to(classes).as_posix():p.read_bytes() for p in classes.rglob("*.class")}
    files["fabric.mod.json"]={"schemaVersion":1,"id":"morn_companion","version":VERSION,
        "name":"Morn Companion","license":"GPL-3.0-only","environment":"client","authors":["sp0x3l"],
        "entrypoints":{"main":["app.morn.client.Presence"],"client":["app.morn.client.Morn"]},"mixins":["morn.mixins.json"],
        "depends":{"minecraft":game_version,"fabricloader":">=0.20.1" if game_version!="26.3" else ">=0.19.5","fabric-api":"*","java":">=25",
                   "mixinextras":">=0.5.0"}}
    files["morn.mixins.json"]={"required":True,"compatibilityLevel":"JAVA_25","package":"app.morn.hooks",
        "client":["SkinMixin","TextureMixin","TagMixin","TabMixin","LandscapeMixin","SkyMixin","HudMixin","ButtonMixin","EmoteModelMixin"],"injectors":{"defaultRequire":1}}
    files["assets/morn/forms.bin"]=mesh()
    files["assets/morn/textures/white.png"]=white()
    art=HERE/"art"
    if not (art/"cloth17.png").is_file():
        subprocess.run(["java","-Djava.awt.headless=true","scripts/LockerArt.java"],cwd=ROOT,check=True)
    for stem in ["badge",*[f"cloth{i}" for i in range(18)]]:
        files[f"assets/morn/textures/{stem}.png"]=(art/(stem+".png")).read_bytes()
    files["assets/morn/font/badge.json"]={"providers":[{"type":"bitmap","file":"morn:badge.png",
        "height":11,"ascent":9,"chars":[chr(0xe982)]}]}
    imported=json.loads((HERE/"licensed-items.json").read_bytes())
    for i,item in imported.items():
        files[f"assets/morn/textures/licensed_thumb_{i}.png"]=base64.b64decode(item.pop("thumb"))
    files["assets/morn/licensed-items.json"]=imported
    for source in (HERE/"licensed").glob("*.json"):
        files[f"assets/morn/licensed/{source.name}"]=source.read_bytes()
    files["assets/morn/THIRD-PARTY-COSMETICS.md"]=(ROOT/"THIRD-PARTY-COSMETICS.md").read_bytes()
    files["assets/morn/locker.json"]=json.loads((HERE/"locker.json").read_bytes())
    files["assets/morn/emote-shop.json"]=json.loads((HERE/"emote-shop.json").read_bytes())
    files["assets/morn/sounds.json"]={"moon_bounce":{"sounds":[{"name":"morn:moon_bounce","stream":False}]}}
    files["assets/morn/sounds/moon_bounce.ogg"]=(HERE/"audio/moon_bounce.ogg").read_bytes()
    files["assets/morn/lang/en_us.json"]={"key.category.morn.controls":"Morn","key.morn.locker":"Open Morn Locker","key.morn.settings":"Open Morn Settings","key.morn.emotes":"Open / stop Morn Emotes"}
    # Dedicated servers need no client mods or custom animation libraries.
    if "--server" in sys.argv:
        server={"schemaVersion":1,"id":"morn_presence","version":VERSION,
            "name":"Morn Presence","license":"GPL-3.0-only","environment":"server",
            "entrypoints":{"main":["app.morn.client.Presence"]},
            "depends":{"minecraft":"26.3","fabricloader":">=0.19.5","fabric-api":"*","java":">=25"}}
        with zipfile.ZipFile(ROOT/("Morn-Presence-"+VERSION+".jar"),"w") as z:
            z.writestr(zipfile.ZipInfo("fabric.mod.json"),json.dumps(server))
            for name,data in files.items():
                if name.startswith("app/morn/client/Presence") and name.endswith(".class"):
                    z.writestr(zipfile.ZipInfo(name),data)
    dest=path/"companion.jar"
    with zipfile.ZipFile(dest,"w") as out:
        for name,item in sorted(files.items()):
            raw=item if isinstance(item,bytes) else json.dumps(item,separators=(",",":")).encode()
            out.writestr(zipfile.ZipInfo(name),raw,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    data=dest.read_bytes()
    print("Morn companion",VERSION,len(data),hashlib.sha256(data).hexdigest())
    if output is not None:
        output.write_bytes(data)
        return
    encoded=base64.b64encode(data)
    # Keep the four text files below the repository web editor size limit.
    split=120*((len(encoded)+479)//480)
    for i,name in enumerate(["companion","companion-part2","companion-part3","companion-part4"]):
        part=encoded[i*split:(i+1)*split]
        out=ROOT/"src-tauri"/(name+".b64")
        out.write_bytes(b"\n".join(part[i:i+120] for i in range(0,len(part),120))+b"\n")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))

