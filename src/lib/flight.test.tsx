import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { PlayerObject } from "skinview3d/libs/model.js"
import { Mesh } from "three"
import { CoinShop } from "../components/CoinShop"
import flight from "../../companion/shop.json"
import { buildLook } from "./studioStage"
import { samplePose } from "./skinMotion"

describe("Morn coin shop",()=>{
  it("renders two articulated wings for each stable catalogue ID and frees them",()=>{
    const player=new PlayerObject()
    const count=player.skin.body.children.length
    const stage=buildLook(player,()=>{})
    expect(new Set(flight.map(m=>m.customId)).size).toBe(flight.length)
    for(const item of flight){
      expect(item.customId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}$/)
      expect(Number.isSafeInteger(item.price) && item.price>0).toBe(true)
      stage.mount([],undefined,item.customId)
      const wings=player.skin.body.children[count]!.children
      expect(wings).toHaveLength(2)
      const pose=samplePose("Walk",0.4)
      stage.pose(0,pose)
      const start=wings[0]!.rotation.y
      stage.pose(.6,pose)
      expect(wings[0]!.rotation.y).not.toBe(start)
      expect(wings[1]!.rotation.y).toBe(-wings[0]!.rotation.y)
      stage.pose(.6,pose,true)
      expect(wings[0]!.rotation.y).toBe(start)
      for(const wing of wings){
        expect(wing).toBeInstanceOf(Mesh)
        expect((wing as Mesh).geometry.getAttribute("position").array.every(Number.isFinite)).toBe(true)
      }
    }
    stage.mount([],undefined,"invalid")
    expect(player.skin.body.children.length).toBe(count)
  })

  it("distinguishes preview, insufficient coins, buy, equip, and unequip",()=>{
    const item=flight[0]!
    function view(points:number,unlocked=false,wearing=false,signedIn=true){
      return renderToStaticMarkup(<CoinShop points={points} selected={item} signedIn={signedIn}
        disabled={false} select={()=>{}} apply={()=>{}}
        collection={{items:[],equipped:null,liveCape:null,livePet:null,creatorEquipped:false,
          catEquipped:false,shopEquipped:wearing?item.customId:null,shopOwned:unlocked?[item.customId]:[]}}/>)
    }
    expect(view(0,false,false,false)).toContain("Sign in to shop")
    expect(view(item.price-10)).toContain("Earn 10 more coins")
    expect(view(item.price)).toContain("Unlock for "+item.price+" coins")
    expect(view(0,true)).toContain("Equip wings")
    expect(view(0,true,true)).toContain("Unequip wings")
  })
})
