import { describe, it, expect } from "vitest"
import { PlayerObject } from "skinview3d/libs/model.js"
import { displayedGear, equipItem, ownsBanner, ownsItem, bannerIndex, closet, emptyFit, chooseItem } from "./locker"
import { samplePose, motions } from "./skinMotion"
import { buildLook } from "./studioStage"

describe("Morn Locker",()=>{
  it("limits preview poses to walking and idle and preserves previous slot data",()=>{
    expect(motions).toEqual(["Idle","Walk"])
    expect(equipItem(emptyFit,32,false).wheel).toEqual(emptyFit.wheel)
  })
  it("keeps the owner banner separate from the instance back slot",()=>{
    expect(ownsBanner("ee9f25a8-443d-46ab-893e-7906168659fe")).toBe(true)
    expect(ownsBanner("_sp0x3l_")).toBe(false)
    const normal={...emptyFit,gear:[1,14]}
    expect(equipItem(normal,bannerIndex,false)).toBe(normal)
    const owner=equipItem(normal,bannerIndex,true)
    expect(displayedGear(owner,true)).toEqual([14,bannerIndex])
    expect(displayedGear(owner,false)).toEqual(normal.gear)
    expect(displayedGear(equipItem(owner,bannerIndex,true),true)).toEqual(normal.gear)
    expect(displayedGear(equipItem(owner,31,true),true)).toEqual([14,31])
  })
  it("replaces only matching slots and keeps both props out of the selectable catalog",()=>{
    expect(closet).toHaveLength(42)
    const fit=[0,14,22,32,33,36]
    expect(chooseItem(fit,31)).toEqual([14,22,32,33,36,31])
    expect(chooseItem(fit,32)).toEqual([0,14,22,33,36])
    expect(closet.every(m=>m.slot!=="prop"&&m.boxes.every(b=>b.length===9&&b.every(Number.isFinite)))).toBe(true)
  })
  it("keeps the original items free and gates only the matching shop IDs",()=>{
    for(let i=0;i<37;i++) expect(ownsItem(i,false)).toBe(true)
    expect(ownsItem(37,false,15)).toBe(false)
    expect([38,39,40,41].map(i=>ownsItem(i,false,5))).toEqual([true,false,true,false])
    expect(closet.every((_,i)=>ownsItem(i,true))).toBe(true)
    expect(ownsItem(42,true)).toBe(false)
    expect(closet.slice(38).map(m=>m.slot)).toEqual(["band","mask","pet","wings"])
  })
  it("switches from wings and pets to the original character without leaving geometry behind",()=>{
    const player=new PlayerObject()
    const count=()=>{let n=0;player.traverse(()=>n++);return n}
    const before=count()
    const look=buildLook(player,()=>{})
    for(const index of motions){
      look.mount([32,33,35])
      look.mount([38,39,40,41])
      look.pose(.45,samplePose(index,.45))
      expect(count()).toBeGreaterThan(before)
    }
    look.reset()
    expect(count()).toBe(before)
  })
})
