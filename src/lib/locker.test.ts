import { describe, it, expect } from "vitest"
import { PlayerObject } from "skinview3d/libs/model.js"
import { Vector3, Mesh } from "three"
import music from "./emoteMusic.json"
import { equipSlot, resolvedSlots, displayedGear, equipItem, ownsBanner, bannerIndex, routines, closet, categories, wheelPages, emptyFit, chooseItem, instruments } from "./locker"
import { samplePose,posePlayer } from "./skinMotion"
import { articulate, buildLook } from "./studioStage"

describe("Morn Locker",()=>{
  it("contains 176 unique closed loops, each accessible through a full wheel page",()=>{
    const ids=categories.slice(1).flatMap(group=>wheelPages(emptyFit,group).flat())
    expect(ids.sort((a,b)=>a-b)).toEqual(routines.map((_,i)=>i))
    expect(ids).toHaveLength(176)
    expect(new Set(routines.map(r=>r.slug)).size).toBe(ids.length)
    expect(new Set(routines.map(r=>JSON.stringify(r.poses))).size).toBe(ids.length)
    for(const group of categories)for(const page of wheelPages(emptyFit,group))expect(page.length).toEqual(8)
    routines.forEach(({poses},i)=>{
      expect(poses[0]![0]).toBe(0)
      expect(poses[0]!.slice(1)).toEqual(poses.at(-1)!.slice(1))
      for(const [n,a] of poses.entries()){
        expect(a).toHaveLength(16)
        expect(a[0]!).toBeGreaterThan(poses[n-1]?.[0]??-1)
        const p=samplePose(i,a[0]!/20+.02)
        expect(Object.values(p).every(Number.isFinite)).toBe(true)
        expect(Math.max(p.leftElbow,p.rightElbow)).toBeLessThan(0)
        expect(Math.min(p.leftKnee,p.rightKnee)).toBeGreaterThan(0)
      }
    })
  })
  it.each(["slim","default"] as const)("preserves %s arm width, continuous UV rows and the original skin",type=>{
    const player=new PlayerObject()
    player.skin.modelType=type
    const skin=player.skin.rightArm.innerLayer as Mesh
    const before=skin.parent!.children.length
    const rig=articulate(player)
    const sleeve=rig.joints[0]!.children[0] as Mesh
    const upper=skin.parent!.children.find(m=>m instanceof Mesh && m!==skin && m.visible) as Mesh
    expect(sleeve.scale.x).toBe(type==="slim"?3:4)
    for(const face of [0,1,4,5]){
      expect(upper.geometry.attributes.uv!.getY(4*face+2)).toBeCloseTo(sleeve.geometry.attributes.uv!.getY(4*face))
    }
    const p=samplePose(38,.37)
    posePlayer(player,p,0);rig.pose(p)
    expect(rig.joints.map(j=>j.rotation.x)).toEqual([p.rightElbow,p.leftElbow,p.rightKnee,p.leftKnee])
    rig.clear()
    expect(skin.parent!.children.length).toEqual(before)
    expect(skin.visible).toBe(true)
  })
  it("targets the corresponding instrument surface on all drum and keyboard strikes",()=>{
    let hits=0
    const player=new PlayerObject(),rig=articulate(player)
    for(const [i,d] of routines.entries()){
      if(d.prop!=="keys"&&d.prop!=="drums")continue
      for(const a of d.poses){
        const p=samplePose(i,a[0]!/20)
        posePlayer(player,p,0);rig.pose(p)
        player.updateMatrixWorld(true)
        for(const j of [0,1]){
          if(!a[14+j])continue
          expect(j?p.hitLeft:p.hitRight).toBeCloseTo(1)
          const contact=new Vector3(0,-6,-2)
          if(d.prop==="drums")contact.set(0,-5.35-4*Math.cos(.15),4*Math.sin(.15))
          const q=player.skin.worldToLocal(rig.joints[j]!.localToWorld(contact))
          const [x,y,z,w,h,depth]=instruments[d.prop].boxes.find(b=>b[7]===6+j)!
          expect(Math.abs(q.x-x!)).toBeLessThan(w!/2+(d.prop==="keys"?1:0))
          expect(Math.abs(q.y-(y!+h!/2-.35))).toBeLessThan(.8)
          expect(Math.abs(q.z+z!)).toBeLessThan(depth!/2+.4)
          hits++
        }
      }
    }
    rig.clear()
    expect(hits).toBeGreaterThan(100)
  })
  it("swaps existing favourites without overwriting either entry",()=>{
    expect(equipSlot(emptyFit,4,96).wheel).toEqual([0,1,2,3,96,5,4,88])
    expect(equipSlot(emptyFit,7,175).wheel).toEqual([0,1,2,3,4,5,96,175])
    expect(emptyFit.wheel).toEqual([0,1,2,3,4,5,96,88])
  })
  it("shows all 176 Morn emotes plus partial pages of installed emotes and pins by UUID",()=>{
    const installed=Array.from({length:11},(_,i)=>({name:"Imported",id:String(i)}))
    const fit={...emptyFit,installed}
    expect(wheelPages(fit,"All emotes").flat()).toEqual(Array.from({length:187},(_,i)=>i))
    expect(wheelPages(fit,"Emotecraft").map(page=>page.length)).toEqual([8,3])
    expect(wheelPages(emptyFit,"Emotecraft")).toEqual([[]])
    const updated=equipSlot(fit,1,186)
    expect(resolvedSlots(updated)[1]).toBe(186)
    expect(resolvedSlots({...updated,installed:installed.slice().reverse()})[1]).toBe(176)
    expect(resolvedSlots({...updated,installed:[]})[1]).toBe(1)
    expect(resolvedSlots(equipSlot(updated,3,186)).slice(1,4)).toEqual([3,2,186])
    expect(resolvedSlots(equipSlot(updated,1,42))[1]).toBe(42)
  })
  it("has music only for dance and instrument routines",()=>{
    expect(music.tracks).toHaveLength(routines.length)
    expect(music.tracks.filter(Boolean)).toHaveLength(64)
    for(const [i,r] of routines.entries()){
      if(r.group==="Dance")expect(["pulse","groove"]).toContain(music.tracks[i])
      else expect(music.tracks[i]).toBe(r.group==="Instruments"?r.prop:null)
    }
    for(const track of Object.values(music.audio))expect(atob(track).slice(0,4)).toBe("OggS")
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
    expect(closet).toHaveLength(38)
    const fit=[0,14,22,32,33,36]
    expect(chooseItem(fit,31)).toEqual([14,22,32,33,36,31])
    expect(chooseItem(fit,32)).toEqual([0,14,22,33,36])
    expect(closet.every(m=>m.slot!=="prop"&&m.boxes.every(b=>b.length===9&&b.every(Number.isFinite)))).toBe(true)
  })
  it("switches from animated instruments and pets to the original character without leaving geometry behind",()=>{
    const player=new PlayerObject()
    const count=()=>{let n=0;player.traverse(()=>n++);return n}
    const before=count()
    const look=buildLook(player,()=>{})
    for(const index of [88,96,62]){
      look.mount([32,33,35],index)
      look.pose(.45,samplePose(index,.45))
      expect(count()).toBeGreaterThan(before)
    }
    look.reset()
    expect(count()).toBe(before)
  })
})
