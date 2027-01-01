import { describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { PlayerObject } from "skinview3d/libs/model.js"
import { Color, Vector3, type Mesh } from "three"
import { capeDepth, motions, posePlayer, raisedLayer, samplePose, tailorCape } from "./skinMotion"
import { fireflyCat } from "./fireflyCat"
import { paintCapeAtlas } from "./capeAtlas"
import { capeCurve } from "./studioStage"
import { Skins } from "../components/Skins"
import { localCapes } from "./capes"
import { settingsMatches } from "../components/Tools"
import { readInvite } from "../components/Friends"
import { spotifyTrack } from "../components/Music"

it("loops a resting cat, a leap and a two-paw catch with one winged firefly", () => {
  const { head } = new PlayerObject().skin
  const cat = fireflyCat(head)
  expect(cat.root.parent).toBe(head)
  const matrix = (name:string) => cat.root.getObjectByName(name)!.matrix
  const y = (name:string) => new Vector3().setFromMatrixPosition(matrix(name)).y
  cat.pose(0)
  const start = cat.root.children.map(part => part.matrix.clone())
  const rest = y("head")
  cat.pose(2.125)
  const standing = y("head")
  expect(standing-rest).toBeGreaterThan(2)
  expect(matrix("wing 1").equals(matrix("wing -1"))).toBe(false)
  expect(matrix("lantern").determinant()).toBeGreaterThan(.1)
  cat.pose(3.375)
  expect(y("head")-standing).toBeGreaterThan(1.9)
  expect(y("hind 1")).toBeGreaterThan(2)
  const bug = new Vector3().setFromMatrixPosition(matrix("firefly"))
  for (const name of ["paw 1","paw -1"]) {
    const paw = new Vector3(0,-1.19,0).applyMatrix4(matrix(name))
    expect(paw.distanceTo(bug)).toBeLessThan(.65)
  }
  cat.pose(4.5)
  expect(matrix("firefly").determinant()).toBe(0)
  cat.pose(6)
  cat.root.children.forEach((part,i)=>expect(part.matrix.equals(start[i]!)).toBe(true))
})

it("gives Vidav's larger cat two green eyes and a back-paw launch with a front-paw landing", () => {
  const cat = fireflyCat(new PlayerObject().skin.head)
  const mesh = (name: string) => cat.root.getObjectByName(name) as Mesh
  const point = new Vector3()
  const bottom = (name: string) => {
    const part = mesh(name)
    const positions = part.geometry.getAttribute("position")
    let low = Infinity
    for (let i = 0; i < positions.count; i++)
      low = Math.min(low, point.fromBufferAttribute(positions, i).applyMatrix4(part.matrix).y)
    return low
  }
  cat.pose(2)
  expect(point.setFromMatrixColumn(mesh("head").matrix, 0).length()).toBeCloseTo(1.25, 2)
  for (const eye of ["left eye", "right eye"]) {
    const colors = mesh(eye).geometry.getAttribute("color")
    const rgb = new Color()
    const palette = new Set<number>()
    for (let i = 0; i < colors.count; i++)
      palette.add(rgb.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).getHex())
    expect(palette.has(0x42e389)).toBe(true)
    expect(palette.has(0xf8bb5e)).toBe(false)
  }
  cat.pose(74 / 24)
  for (const side of [-1, 1]) {
    expect(bottom("hind " + side)).toBeCloseTo(0, 2)
    expect(bottom("paw " + side)).toBeGreaterThan(1)
  }
  // Gravity changes the torso's velocity by the same amount each frame.
  const arc = Array.from({ length: 15 }, (_, i) => {
    cat.pose((74 + i) / 24)
    return point.setFromMatrixPosition(mesh("body").matrix).y
  })
  for (let i = 1; i < arc.length - 1; i++)
    expect(arc[i+1]! - 2*arc[i]! + arc[i-1]!).toBeCloseTo(-.091, 2)
  for (const side of [-1, 1]) {
    expect(bottom("paw " + side)).toBeLessThan(.1)
    expect(bottom("hind " + side)).toBeGreaterThan(.4)
  }
  cat.pose(89 / 24)
  expect(bottom("hind 1")).toBeCloseTo(0, 2)
})

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

describe("3D wardrobe", () => {
  it("shows imports and owned rewards with the active profile's Minecraft capes", () => {
    const client = new QueryClient()
    const render = (id: string, official: boolean) => {
      const capes = official ? [{ id: "pan", alias: "Pan", active: true, url: "pan-url" }] : []
      client.setQueryData(["accounts"], { accounts: [{ active: true, signedIn: true,
        profile: { id, name: "Player", skins: [], capes } }] })
      return renderToStaticMarkup(<QueryClientProvider client={client}><Skins/></QueryClientProvider>)
    }
    const collection = { items: [{ id: "i", name: "Northern lights", image: "import-png" }],
      equipped: "i", creatorEquipped: false, catEquipped: true, liveCape: null, livePet: null }
    const reward = { owned: true, id: "vidav", points: 0, daily: 10, cost: 300 }
    client.setQueryData(["morn","customCloaks","a",{}], collection)
    client.setQueryData(["morn","dailyPoints","a",{}], reward)
    const html = render("a", true)
    expect(html).toContain("3 owned")
    expect(html).toContain("Classic · Northern lights")
    expect(html).toContain("Pan")
    expect(html).toContain("VidavAFK × Morn")
    expect(html).toContain("Remove Morn cape")
    expect(html).not.toContain("Unlock for")
    expect(render("b", false)).not.toMatch(/Northern lights|VidavAFK|Pan<\/button>/)
    client.setQueryData(["morn","dailyPoints","a",{}], { ...reward, owned: false, points: 300 })
    const locked = render("a", false)
    expect(locked).toContain("1 owned")
    expect(locked).toContain("Northern lights")
    expect(locked).not.toContain("VidavAFK")
    client.clear()
  })
  it("keeps a creator unlock outside all 16 import slots and ignores unrelated live items", () => {
    const items = Array.from({ length: 16 }, (_, i) => ({ id: String(i), name: "Cape", image: "png" }))
    const collection = { items, equipped: null, creatorEquipped: true, catEquipped: true,
      liveCape: null, livePet: null }
    const reward = { owned: true, id: "vidav", points: 0, daily: 10, cost: 300 }
    const catalog = [{ id: "live", image: "other", name: "Live", model: null, creator: true }]
    const options = localCapes(collection, reward, "moon", catalog)
    expect(options.items).toHaveLength(17)
    expect(options.worn?.id).toBe("vidav")
    expect(items).toHaveLength(16)
    expect(localCapes(collection, { ...reward, owned: false }, "moon").worn).toBeUndefined()
    expect(localCapes({ ...collection, creatorEquipped: false, liveCape: "live" },
      reward, "moon", catalog).worn?.name).toBe("Live")
  })
  it("uses the equipped skin and cape rather than the first saved item", () => {
    const client = new QueryClient()
    const texture = { id: "worn", url: "texture", variant: "SLIM", active: true }
    const cape = { id: "cape", url: "cape-url", alias: "Pan", active: true }
    client.setQueryData(["accounts"], { accounts: [{ active: true, signedIn: true, profile: {
      name: "Tester", id: "p", skins: [texture], capes: [cape],
    }}] })
    client.setQueryData(["morn","skinTexture","p",{ kind:"skin", texture:"worn", revision:"texture" }], { image:"active-png",variant:"slim" })
    client.setQueryData(["morn","skinTexture","p",{ kind:"cape", texture:"cape", revision:"cape-url" }], { image:"cape-png",variant:null })
    client.setQueryData(["morn","skins","",{}], [{id:"saved",name:"Saved",tags:"",image:"other-png",variant:"classic"}])
    const result = renderToStaticMarkup(<QueryClientProvider client={client}><Skins/></QueryClientProvider>)
    expect(result).toMatch(/My cloaks<\/button>.*Creator capes<\/button>.*In game<\/button>/)
    expect(result).not.toContain("VidavAFK")
    expect(result).toContain("Tester in 3D")
    expect(result).toContain("Now wearing")
    expect(result).toContain("Slim · Pan")
    expect(result).toContain("Saved")
    expect(result.match(/class="skin-face"/g)).toHaveLength(2)
    expect(result.match(/src="active-png"/g)).toHaveLength(2)
    expect(result.match(/src="other-png"/g)).toHaveLength(2)
    expect(result).not.toContain('src="cape-png"')
    expect(result.match(/<canvas/g)).toHaveLength(1)
    client.clear()
  })
  it("has distinct idle and walking poses with working limb and cape transforms", () => {
    const model = new PlayerObject()
    const poses = motions.map(mode => samplePose(mode, .4))
    expect(new Set(poses.map(p => [p.rightLift, p.armX, p.legX].join(",")))).toHaveLength(2)
    for (const p of poses) {
      posePlayer(model, p, 1)
      model.updateMatrixWorld(true)
      expect(model.cape.rotation.x).toBe(0)
      expect(model.cape.position.z).toBeCloseTo(-2.72)
      expect(model.skin.rightArm.matrixWorld.elements.every(Number.isFinite)).toBe(true)
      expect(model.skin.rightLeg.rotation.x).toEqual(-model.skin.leftLeg.rotation.x)
    }
  })
  it("wraps a flat print around both sides, shoulders and hem without gaps", () => {
    const image = { width: 80, height: 128 } as HTMLImageElement
    const ctx = { drawImage: vi.fn(), imageSmoothingEnabled: true }
    const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
    paintCapeAtlas(canvas, image)
    expect([canvas.width, canvas.height, ctx.imageSmoothingEnabled]).toEqual([512, 256, false])
    expect(ctx.drawImage.mock.calls).toEqual([
      [image, 8, 8], [image, 96, 8],
      [image, 0, 0, 1, 128, 0, 8, 8, 128], [image, 79, 0, 1, 128, 88, 8, 8, 128],
      [image, 0, 0, 80, 1, 8, 0, 80, 8], [image, 0, 127, 80, 1, 88, 0, 80, 8],
    ])
  })
  it("keeps a thin lining with a small, visible wave during motion", () => {
    expect(capeDepth).toBeGreaterThan(0)
    expect(capeDepth).toBeLessThanOrEqual(0.5)
    const times = Array.from({ length: 240 }, (_, i) => i / 60)
    const hem = times.map(t => capeCurve(t, 1)[16]!.z)
    const span = Math.max(...hem) - Math.min(...hem)
    expect(span).toBeGreaterThan(0.1)
    expect(span).toBeLessThan(0.8)
    for (const mode of motions) {
      const lift = times.map(t => samplePose(mode, t).cape)
      expect(Math.max(...lift) - Math.min(...lift)).toBeLessThan(0.11)
    }
  })
  it("keeps the cape pinned at its shoulders and bends its hem", () => {
    const cape = new PlayerObject().cape.cape
    const wave = tailorCape(cape)
    const pos = cape.geometry.getAttribute("position")
    const top = Array.from({length:pos.count},(_,n)=>n).filter(n=>pos.getY(n)===8)
    expect(top.length).toBeGreaterThan(0)
    for (let i=0; i<120; i++) {
      wave(i/60, i<55 ? .9 : 0)
      for (const axis of ["getY","getZ"] as const) {
        const positions = top.map(n=>pos[axis](n))
        expect(Math.min(...positions)+Math.max(...positions)).toBeCloseTo(0,5)
      }
      if (i===50) expect(Math.max(...pos.array.filter((_,j)=>j%3===2))).toBeGreaterThan(8)
    }
    for (const v of cape.geometry.getAttribute("uv").array) expect(v>=0 && v<=1).toBe(true)
  })
  it("extrudes just painted pixels on both slim and classic sleeves", () => {
    for (const variant of ["slim","default"] as const) {
      const player = new PlayerObject()
      player.skin.modelType = variant
      const pixels = new Uint8ClampedArray(64*64*4)
      const sleeve = player.skin.rightArm.outerLayer as Mesh
      expect(raisedLayer(sleeve,pixels).getAttribute("position").count).toBe(0)
      pixels[4*(64*36+44)+3]=255
      const mesh = raisedLayer(sleeve,pixels)
      expect(mesh.getAttribute("position").count).toBe(20)
      expect(mesh.getAttribute("normal").array.every(Number.isFinite)).toBe(true)
      pixels[4*(64*36+45)+3]=255
      // Two touching voxels have two top faces and six exposed edges.
      expect(raisedLayer(sleeve,pixels).getAttribute("position").count).toBe(32)
    }
  })
})

it("finds settings across sections using synonyms", () => {
  expect(settingsMatches("  JaVa RAM ")).toEqual(["Minecraft"])
  expect(settingsMatches("yellow")).toEqual(["Display"])
  expect(settingsMatches("update")).toEqual(["About"])
  expect(settingsMatches("notifications")).toEqual(["Launcher"])
  expect(settingsMatches("xyzzy")).toEqual([])
})
it("accepts only Spotify track links and URIs", () => {
  const id="1234567890ABCDEFGHIJKL"
  expect(spotifyTrack("https://open.spotify.com/track/"+id+"?si=123")).toBe(id)
  expect(spotifyTrack("spotify:track:"+id)).toBe(id)
  expect(spotifyTrack("https://open.spotify.com.fake/track/"+id)).toBeUndefined()
  expect(spotifyTrack("javascript:play()")).toBeUndefined()
})
it("rejects stale, non-chat and malformed invitations", () => {
  const ticket="16ea6293-a2d5-4f17-8782-76a4c09f7ca2"
  const valid="v=0\r\na=fingerprint:sha-256 AA:00\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n"
  const code=(sdp=valid,expires=Date.now()+1000) => "morn-chat-v1."+btoa(JSON.stringify({ticket,type:"offer",sdp,expires}))
  expect(readInvite(code()).ticket).toBe(ticket)
  for(const input of [code(valid,1),code(valid+"m=video 81\r\n"),code(""),"morn-chat-v1.?","x".repeat(50000)])
    expect(()=>readInvite(input)).toThrow()
})

it("only shows retained locker categories",async()=>{
  const { Cosmetics } = await import("../components/Cosmetics")
  const { emptyFit } = await import("./locker")
  const html=renderToStaticMarkup(<Cosmetics owner={false} fit={emptyFit} chosen={-1} choose={vi.fn()} save={vi.fn()} blocked={false} enabled={true}/>)
  expect(html).toContain("Goldfish")
  expect(html).toContain("Black &amp; pink cloak")
  for(const name of ["Wings","Headwear","Emotes","Bundles","Jetpack","Tuxedo kitten"])expect(html).not.toContain(name)
})
