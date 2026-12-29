import {describe,expect,it} from "vitest"
import {block,createWorld,HEIGHT,WIDTH,DEPTH,VOLUME,materials,moveAxis,packWorld,unpackWorld,saveWorlds,loadWorlds,setBlock,spawn,target,touches,place,visible} from "./guestWorld"
function empty(){
  const w=createWorld("Test",3,"test")
  w.blocks.fill(0)
  for(let x=0;x<WIDTH;x++)for(let z=0;z<DEPTH;z++)w.blocks[z*WIDTH+x]=3
  w.position=[12.5,1,12.5]
  return w
}
describe("Morn Wilds world engine",()=>{
  it("generates deterministic independent terrain with a safe spawn",()=>{
    const a=createWorld("A",123,"a"),b=createWorld("B",123,"b"),c=createWorld("C",321,"c")
    expect(a.blocks.length).toBe(VOLUME)
    expect(a.blocks).toEqual(b.blocks)
    expect(a.blocks).not.toEqual(c.blocks)
    expect(touches(a,spawn(a))).toBe(false)
    expect(a.blocks.some(n=>n===4)).toBe(true)
    expect(a.blocks.every(n=>n<=materials.length)).toBe(true)
  })
  it("removes and places unlimited creative materials but preserves the foundation",()=>{
    const w=empty()
    expect(setBlock(w,12,1,14,5)).toBe(true)
    expect(setBlock(w,12,0,14,0)).toBe(false)
    expect(setBlock(w,-1,2,14,5)).toBe(false)
    expect(setBlock(w,12,HEIGHT,14,5)).toBe(false)
    expect(setBlock(w,12,1,14,9)).toBe(false)
    expect(visible(w,12,1,14)).toBe(true)
    const hit=target(w,[12.5,1.5,12.5],[0,0,1])!
    expect(hit.cell).toEqual([12,1,14])
    expect(hit.previous).toEqual([12,1,13])
    expect(place(w,w.position,hit,8)).toBe(true)
    expect(block(w,12,1,13)).toBe(8)
    expect(setBlock(w,...hit.cell,0)).toBe(true)
    expect(block(w,...hit.cell)).toBe(0)
  })
  it("does not place a block in the player and prevents walking through a wall",()=>{
    const w=empty(),p:[number,number,number]=[12.5,1,12.5]
    setBlock(w,12,1,13,3)
    const hit=target(w,[12.5,1.5,12.5],[0,0,1])!
    expect(place(w,p,hit,8)).toBe(false)
    expect(block(w,12,1,12)).toBe(0)
    expect(moveAxis(w,p,2,3)).toBe(false)
    expect(p[2]).toBeLessThan(13)
    expect(touches(w,p)).toBe(false)
    expect(moveAxis(w,p,1,-2)).toBe(false)
    expect(p[1]).toBeGreaterThanOrEqual(1)
  })
  it("saves multiple worlds and restores block edits and camera, without an account",()=>{
    const a=empty(),b=createWorld("Other",111,"other")
    setBlock(a,10,9,10,7)
    a.position=[10.5,10.02,10.5];a.yaw=1.4;a.pitch=.3
    let raw=""
    const storage={getItem:()=>raw,setItem:(_key:string,value:string)=>{raw=value}}
    saveWorlds(storage,[a,b])
    const worlds=loadWorlds(storage)
    expect(worlds.map(w=>w.id)).toEqual(["test","other"])
    expect(block(worlds[0]!,10,9,10)).toBe(7)
    expect(worlds[0]!.position).toEqual(a.position)
    expect(worlds[0]!.yaw).toBe(1.4)
    expect(worlds[1]!.blocks).toEqual(b.blocks)
  })
  it("rejects malformed and corrupt exported worlds",()=>{
    const a=empty()
    expect(()=>unpackWorld({...packWorld(a),blocks:"AA"})).toThrow()
    expect(()=>unpackWorld({...packWorld(a),position:[1,2,NaN]})).toThrow()
    expect(()=>unpackWorld({...packWorld(a),format:2})).toThrow()
    a.blocks[5]=0
    expect(()=>unpackWorld(packWorld(a))).toThrow()
  })
  it("finds targets from arbitrary directions and stops at reach",()=>{
    const w=empty()
    setBlock(w,20,2,20,4)
    expect(target(w,[20.5,2.5,19.5],[0,0,1])?.cell).toEqual([20,2,20])
    expect(target(w,[20.5,2.5,21.5],[0,0,-1])?.cell).toEqual([20,2,20])
    expect(target(w,[20.5,2.5,5.5],[0,0,1])).toBeNull()
    expect(target(w,[20.5,2.5,5.5],[0,0,0])).toBeNull()
  })
})
