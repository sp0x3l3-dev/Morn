import { describe, it, expect, vi } from "vitest"
import { Mesh, Texture, TextureLoader } from "three"
import { PlayerObject } from "skinview3d/libs/model.js"
import { displayedGear, equipItem, ownsBanner, ownsItem, bannerIndex, closet, emptyFit, chooseItem, retainedItem } from "./locker"
import { samplePose } from "./skinMotion"
import { buildLook } from "./studioStage"

describe("Cloaks and goldfish",()=>{
  it("keeps stable IDs and rejects every retired item, even for the owner",()=>{
    expect(closet).toHaveLength(102)
    expect(closet.flatMap((_,i)=>retainedItem(i)?[i]:[])).toEqual([0,1,2,3,4,5,6,7,8,9,10,11,12,13,36,37,42,50,58,66,74,82,...Array.from({length:12},(_,i)=>90+i)])
    expect(closet[36]?.name).toBe("Goldfish")
    expect(ownsItem(37,false)).toBe(false)
    expect(ownsItem(37,true)).toBe(true)
    for(const id of [14,30,32,38,40,86,102,1008])expect(ownsItem(id,true)).toBe(false)
  })
  it("filters old outfits, keeps fish and replaces cloaks independently",()=>{
    const fit={...emptyFit,gear:[1,14,32,36]}
    expect(displayedGear(fit,false)).toEqual([1,36])
    expect(chooseItem(fit.gear,42)).toEqual([36,42])
    expect(chooseItem([1,36,90],94)).toEqual([1,36,94])
    expect(equipItem(fit,32,true)).toBe(fit)
    expect(ownsBanner("3394d324-e640-4501-8768-65da3bba284e")).toBe(true)
    expect(ownsBanner("3394D324E6404501876865DA3BBA284E")).toBe(true)
    expect(ownsBanner("ee9f25a8-443d-46ab-893e-7906168659fe")).toBe(false)
    expect(ownsBanner("_sp0x3I_")).toBe(false)
    expect(ownsBanner("3394d324e6404501876865da3bba284e-")).toBe(false)
    const owner=equipItem(fit,bannerIndex,true)
    expect(displayedGear(owner,true)).toEqual([36,37])
    expect(displayedGear(owner,false)).toEqual([1,36])
  })
  it("mounts retained gear and clears it cleanly",()=>{
    const player=new PlayerObject()
    const count=()=>{let n=0;player.traverse(()=>n++);return n}
    const before=count()
    // The Node test checks attachment geometry, not browser image loading.
    const texture = vi.spyOn(TextureLoader.prototype, "load").mockImplementation(() => new Texture())
    const look=buildLook(player,()=>{})
    try {
      look.mount([14,32,40])
      expect(count()).toBe(before)
      look.mount([0,36])
      look.pose(.45,samplePose("Walk",.45))
      expect(count()).toBeGreaterThan(before)
      expect(texture).toHaveBeenCalled()
      look.reset()
      expect(count()).toBe(before)
    } finally {
      look.reset()
      texture.mockRestore()
    }
  })
})

it("uses one standard cloak with the same cut, anchor, lining and motion for the moon print",()=>{
  const texture=vi.spyOn(TextureLoader.prototype,"load").mockImplementation(()=>new Texture())
  const player=new PlayerObject()
  const look=buildLook(player,()=>{})
  const capture=(creator:boolean)=>{
    look.mount([0],creator?{image:"cape",glow:"moon"}:undefined)
    const root=player.skin.body.children.at(-1)!
    const [lining,print,glow]=root.children as Mesh[]
    expect(root.children).toHaveLength(creator?3:2)
    if(creator)expect(glow!.geometry).toBe(print!.geometry)
    return ["Idle","Walk"].flatMap(mode=>[0,.75,2].map(t=>{
      look.pose(t,samplePose(mode==="Walk"?"Walk":"Idle",t))
      return [root.position.toArray(), ...[lining!,print!].map(m=>Array.from(m.geometry.getAttribute("position").array))]
    }))
  }
  try {
    const regular=capture(false)
    expect(capture(true)).toEqual(regular)
    expect(capture(false)).toEqual(regular)
  } finally { look.reset();texture.mockRestore() }
})
