import {describe,it,expect} from "vitest"
import {shuffledScenes,sceneDuration} from "../components/Scenery"
import {artworkIndex, artworkForVersion, keyArtwork, officialArtwork, releaseArtworkKind, versionArtwork} from "./versionArtwork"
import {capeCurve} from "./studioStage"
import {capeDepth} from "./skinMotion"
describe("scenery and cloak motion",()=>{
  it("rotates every ten seconds with no repeats within a deck or across the join",()=>{
    expect(sceneDuration).toBe(10000)
    for(let last=0;last<versionArtwork.length;last++) for(const n of [0,.21,.42,.99]){
      const deck=shuffledScenes(last,()=>n)
      expect(deck[0]).not.toBe(last)
      expect(deck.sort()).toEqual([0,1,2,3,4,5])
    }
  })
  it("assigns the current six supported versions distinct packaged artwork",()=>{
    const versions=["1.21.11","26.1","26.1.1","26.1.2","26.2","26.3"]
    expect(versions.map(artworkIndex)).toEqual([0,1,2,3,4,5])
    expect(new Set(versions.map(artworkForVersion)).size).toBe(6)
    expect(artworkIndex("26.3-snapshot-1")).toBe(3)
    expect(artworkIndex("25w12a")).toBe(3)
    expect(artworkIndex("1.18.2")).toBe(1)
    expect(artworkIndex("unknown")).toBe(0)
    expect(releaseArtworkKind("26.3")).toBe("release-26.3")
    expect(releaseArtworkKind("26.3-snapshot-1")).toBeUndefined()
    expect(releaseArtworkKind("../bad")).toBeUndefined()
  })
  it("links exact source artwork for the six new releases and the key-art article",()=>{
    const versions=["1.21.11","26.1","26.1.1","26.1.2","26.2","26.3"]
    const links=versions.map(version=>officialArtwork(version))
    expect(new Set(links.map(art=>art?.image)).size).toBe(6)
    for(const [index,art] of links.entries()){
      expect(art?.version).toBe(versions[index])
      expect(new URL(art!.image).origin).toBe("https://www.minecraft.net")
    }
    expect(keyArtwork.image).toContain("/key-art/NewKeyArt_Header.jpg")
    expect(officialArtwork("constructor")).toBeUndefined()
    expect(officialArtwork("unknown")).toBeUndefined()
  })
  it("has a substantial fabric depth and moving hem even at full stride",()=>{
    expect(capeDepth).toBeGreaterThan(1)
    const ends=Array.from({length:60},(_,i)=>capeCurve(i*.1,1).at(-1)!.z)
    expect(Math.max(...ends)-Math.min(...ends)).toBeGreaterThan(.4)
  })
  it("anchors the cloak and lets the hem move without stretching",()=>{
    for(let i=0;i<60;i++){
      const rows=capeCurve(i*.1,1)
      expect(rows).toHaveLength(17)
      expect(rows[0]).toEqual({y:0,z:0})
      for(let j=1;j<rows.length;j++){
        const a=rows[j-1]!, b=rows[j]!
        expect(Math.hypot(a.y-b.y,a.z-b.z)).toBeCloseTo(1)
        expect(b.z).toBeLessThan(a.z)
      }
    }
  })
})
