import {describe,it,expect} from "vitest"
import {shuffledScenes,sceneDuration} from "../components/Scenery"
import {capeCurve} from "./studioStage"
describe("scenery and cloak motion",()=>{
  it("rotates every ten seconds with no repeats within a deck or across the join",()=>{
    expect(sceneDuration).toBe(10000)
    for(let last=0;last<7;last++) for(const n of [0,.21,.42,.99]){
      const deck=shuffledScenes(last,()=>n)
      expect(deck[0]).not.toBe(last)
      expect(deck.sort()).toEqual([0,1,2,3,4,5,6])
    }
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
