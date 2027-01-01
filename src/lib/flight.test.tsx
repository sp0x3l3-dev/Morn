import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { PlayerObject } from "skinview3d/libs/model.js"
import { Mesh } from "three"
import { CoinShop } from "../components/CoinShop"
import shop from "../../live/shop.json"
import { buildLook } from "./studioStage"
import { samplePose } from "./skinMotion"

describe("Morn coin shop",()=>{
  it("poses each outfit, respects reduced motion and clears every bone",()=>{
    const player=new PlayerObject()
    const stage=buildLook(player,()=>{})
    const snapshot=()=>{
      const values:number[]=[]
      player.traverse(node=>{
        if(!node.name.startsWith("outfit-"))return
        const mesh=node.children[0] as Mesh
        values.push(...node.rotation.toArray().slice(0,3).map(Number))
        for(const field of ["position","color"])values.push(...mesh.geometry.getAttribute(field).array)
      })
      return values
    }
    expect(new Set(shop.items.map(m=>m.customId)).size).toBe(shop.items.length)
    for(const item of shop.items){
      expect(item.customId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}$/)
      expect(Number.isSafeInteger(item.price) && item.price>0).toBe(true)
      stage.mount([],undefined,item)
      const pose=samplePose("Walk",0.4)
      stage.pose(0,pose,true)
      const start=snapshot()
      expect(start.length).toBeGreaterThan(1000)
      expect(start.every(Number.isFinite)).toBe(true)
      stage.pose(.6,pose)
      expect(snapshot().some((x,i)=>x!==start[i])).toBe(true)
      stage.pose(1.7,pose,true)
      expect(snapshot().every((x,i)=>x===start[i])).toBe(true)
    }
    stage.mount([])
    expect(snapshot()).toHaveLength(0)
  })

  it("distinguishes preview, insufficient coins, buy, equip, and unequip",()=>{
    const item=shop.items[0]!
    function view(points:number,unlocked=false,wearing=false,signedIn=true){
      return renderToStaticMarkup(<CoinShop offers={shop.items} points={points} selected={item} signedIn={signedIn}
        disabled={false} select={()=>{}} apply={()=>{}}
        collection={{items:[],equipped:null,liveCape:null,livePet:null,creatorEquipped:false,
          catEquipped:false,shopEquipped:wearing?item.customId:null,shopOwned:unlocked?[item.customId]:[]}}/>)
    }
    expect(view(0,false,false,false)).toContain("Sign in to shop")
    expect(view(item.price-10)).toContain("Earn 10 more coins")
    expect(view(item.price)).toContain("Unlock for "+item.price+" coins")
    expect(view(0,true)).toContain("Equip outfit")
    expect(view(0,true,true)).toContain("Unequip outfit")
  })
})
