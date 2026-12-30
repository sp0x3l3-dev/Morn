import { describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { PlayerObject } from "skinview3d/libs/model.js"
import type { Mesh } from "three"
import { motions, posePlayer, raisedLayer, samplePose, tailorCape } from "./skinMotion"
import { Skins } from "../components/Skins"
import { settingsMatches } from "../components/Tools"
import { readInvite } from "../components/Friends"
import { spotifyTrack } from "../components/Music"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

describe("3D wardrobe", () => {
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
      expect(model.cape.rotation.x).toBeCloseTo(p.cape)
      expect(model.skin.rightArm.matrixWorld.elements.every(Number.isFinite)).toBe(true)
      expect(model.skin.rightLeg.rotation.x).toEqual(-model.skin.leftLeg.rotation.x)
    }
  })
  it("keeps the cape pinned at its shoulders and bends its hem", () => {
    const cape = new PlayerObject().cape.cape
    const wave = tailorCape(cape)
    const pos = cape.geometry.getAttribute("position")
    const before = Array.from({length:pos.count},(_,n)=>[pos.getY(n),pos.getZ(n)])
    wave(2,.55)
    const top = before.map(([y],n) => y === 8 ? n : -1).filter(n=>n>=0)
    expect(top.length).toBeGreaterThan(0)
    for (const n of top) expect([pos.getY(n),pos.getZ(n)]).toEqual(before[n])
    expect(before.some(([y,z],n)=> y === -8 && pos.getZ(n)!==z)).toBe(true)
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
