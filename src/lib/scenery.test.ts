import {describe,it,expect} from "vitest"
import {shuffledScenes,sceneDuration} from "../components/Scenery"
import {artworkIndex, artworkForVersion, versionArtwork} from "./versionArtwork"
import {capeCurve} from "./studioStage"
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
