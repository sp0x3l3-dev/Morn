"""Rebuild the opt-in Fabric 26.3 client with JDK 25, Python 3.11 and Node 24.
Run python3 companion/build.py --fetch to verify and compile against upstream
dependencies in a temporary directory. Alternatively use an existing CLASSPATH.
The distributable contains only Morn's own classes, geometry and animations.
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
VERSION = "0.9.14"
PINNED = {
    "https://maven.fabricmc.net/org/ow2/asm/asm/9.10.1/asm-9.10.1.jar": "ed825d10ab1399c8c0cb669e688cf0c8c82629b4c8399b58352b68e92ca10fcb",
    "https://maven.fabricmc.net/net/fabricmc/sponge-mixin/0.17.5+mixin.0.8.7/sponge-mixin-0.17.5+mixin.0.8.7.jar": "03f0065023bfc3045d71bfb99872451d9ad5a0800a5a0dac34ab8c7d5c134f5d",
    "https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar": "d0c5a082e07410aaff9de7ab196aa6b4236002870f9ba3ad5c1260fcce5110ad",
    "https://cdn.modrinth.com/data/P7dR8mSH/versions/uim1dISX/fabric-api-0.170.0%2B26.3.jar": "b09d2387498d66f1abaf68a88ad7d26e9f59d2a3eb75e6f7c4cd25b4972ce63b",
    "https://cdn.modrinth.com/data/pZ2wrerK/versions/T9OIqPwN/emotecraft-for-MC26.1-26.4-3.6.0-b.build.182.jar": "32903265d8f91d5c21cf1b53a2a4c6472fbc869f142f70a579f386019e055773",
    "https://cdn.modrinth.com/data/ha1mEyJS/versions/akwsPdPB/PlayerAnimationLibMerged-1.3.1%2Bmc.26.x.jar": "22cdff52da8655583c4e1b01cc645c7a5945b54c45f2d60c91b490ce509c9c0d"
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
        if "fabric-api-" in url or "PlayerAnimationLib" in url:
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

def bonus(index):
    # Right arm pitch and roll, left arm pitch and roll, torso yaw, leg stride.
    name,keys = [
        ("Solar sweep",[(0,12,0,-12,0,0),(-35,65,-60,-42,26,12),(-148,28,-132,-35,0,0),
                         (-60,42,-35,-65,-26,-12),(0,12,0,-12,0,0)]),
        ("Cross step",[(-18,-20,-18,20,0,0),(-65,-39,19,-52,23,32),(-10,72,-10,-72,0,0),
                        (19,52,-65,39,-23,-32),(-18,-20,-18,20,0,0)])][index]
    step=9 if index==0 else 6
    moves=[]
    for j,(a,b,c,d,yaw,stride) in enumerate(keys):
        for bone,p,r,y in [("rightArm",a,b,0),("leftArm",c,d,0),("body",0,0,yaw),
                           ("rightLeg",stride,-stride//3,0),("leftLeg",-stride,stride//3,0),
                           ("head",-j%2*8,0,-yaw//2)]:
            moves.append({"tick":j*step,"turn":0,"easing":"EASEINOUTQUAD",bone:{"pitch":p,"roll":r,"yaw":y}})
    return {"name":"Morn · "+name,"version":2,"author":"sp0x3l","description":"Morn emotes",
            "uuid":f"6711aa47-ddd3-48b8-8358-927f58bb{8+index:04x}",
            "emote":{"degrees":True,"isLoop":True,"beginTick":0,"endTick":4*step,"returnTick":0,
                     "stopTick":4*step+5,"previewTick":step,"moves":moves}}

def build(path):
    classes=path/"classes"
    classes.mkdir()
    cp=fetch(path) if "--fetch" in sys.argv else os.environ["CLASSPATH"]
    subprocess.run(["javac","-proc:none","--release","25","-encoding","UTF-8","-g:none","-cp",cp,
                    "-d",str(classes),*map(str,sorted(HERE.glob("*.java")))],check=True)
    files={p.relative_to(classes).as_posix():p.read_bytes() for p in classes.rglob("*.class")}
    files["fabric.mod.json"]={"schemaVersion":1,"id":"morn_companion","version":VERSION,
        "name":"Morn Companion","license":"GPL-3.0-only","environment":"client","authors":["sp0x3l"],
        "entrypoints":{"main":["app.morn.client.Presence"],"client":["app.morn.client.Morn"]},"mixins":["morn.mixins.json"],
        "depends":{"minecraft":"26.3","fabricloader":">=0.19.5","fabric-api":"*","java":">=25",
                   "emotecraft":">=3.6.0-","player_animation_library":">=1.3.0"}}
    files["morn.mixins.json"]={"required":True,"compatibilityLevel":"JAVA_25","package":"app.morn.hooks",
        "client":["MotionMixin","SkinMixin","TextureMixin","JointsMixin","TagMixin","TabMixin","WheelMixin"],"injectors":{"defaultRequire":1}}
    files["assets/morn/forms.bin"]=mesh()
    files["assets/morn/textures/white.png"]=white()
    art=HERE/"art"
    if not (art/"cloth17.png").is_file():
        subprocess.run(["java","-Djava.awt.headless=true","scripts/LockerArt.java"],cwd=ROOT,check=True)
    for stem in ["badge",*[f"cloth{i}" for i in range(18)],*[f"ring{i}" for i in range(9)]]:
        files[f"assets/morn/textures/{stem}.png"]=(art/(stem+".png")).read_bytes()
    files["assets/morn/font/badge.json"]={"providers":[{"type":"bitmap","file":"morn:badge.png",
        "height":11,"ascent":9,"chars":[chr(0xe982)]}]}
    for name in ("dances.json","locker.json"):
        files["assets/morn/"+name]=(HERE/name).read_bytes()
    routines=json.loads((HERE/"dances.json").read_bytes())
    music=json.loads((ROOT/"src/lib/emoteMusic.json").read_bytes())
    tracks=music["tracks"]
    if len(tracks)!=len(routines) or set(music["audio"])!={"keys","drums","groove","pulse"}:
        raise ValueError("Invalid music manifest")
    for routine,track in zip(routines,tracks):
        allowed={"pulse","groove"} if routine["group"]=="Dance" else (
            {"drums","keys"} & {routine["prop"]} if routine["group"]=="Instruments" else {None})
        if track not in allowed: raise ValueError("Wrong track for "+routine["name"])
    files["assets/morn/tracks.json"]=tracks
    files["assets/morn/sounds.json"]={k:{"sounds":["morn:"+k]} for k in music["audio"]}
    for k,v in music["audio"].items():
        data=base64.b64decode(v,validate=True)
        if not data.startswith(b"OggS"): raise ValueError("Invalid Ogg track")
        files["assets/morn/sounds/"+k+".ogg"]=data
    for i,routine in enumerate(routines):
        moves=[]
        for t,a,b,c,d,h,k,r,l,e,f,m,n,y,_,_ in routine["poses"]:
            for bone,pitch,roll,yaw,bend in (("rightArm",a,b,0,e),("leftArm",c,d,0,f),
                    ("rightLeg",r,0,0,m),("leftLeg",l,0,0,n),("body",0,0,y,0),("head",h,0,k,0)):
                pose={"pitch":pitch,"roll":roll,"yaw":yaw}
                if bend:pose["bend"]=bend
                moves.append({"tick":t,"turn":0,"easing":"EASEINOUTQUAD",bone:pose})
        files[f"assets/morn/dance/{i}.json"]={"version":2,"name":"Morn · "+routine["name"],
            "author":"sp0x3l","description":routine["group"],"uuid":f"6711aa47-ddd3-48b8-8358-927f58bc{i:04x}",
            "emote":{"degrees":True,"isLoop":True,"beginTick":0,"endTick":t,"returnTick":0,
                     "stopTick":t+5,"previewTick":routine["poses"][1][0],"moves":moves}}
    for n in range(2):
        files[f"assets/morn/bonus{n}.json"]=bonus(n)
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
    encoded=base64.b64encode(data)
    # Keep both text files below the repository web editor size limit.
    split=120*((len(encoded)+239)//240)
    for name,part in [("companion",encoded[:split]),("companion-part2",encoded[split:])]:
        out=ROOT/"src-tauri"/(name+".b64")
        out.write_bytes(b"\n".join(part[i:i+120] for i in range(0,len(part),120))+b"\n")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
