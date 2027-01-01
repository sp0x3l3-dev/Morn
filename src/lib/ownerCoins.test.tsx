import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import type { Player } from "./auth"
import { giftInput, OwnerCoins } from "../components/OwnerCoins"

const owner: Player = {
  active: true, signedIn: true, refreshing: false, removing: false, needsLogin: false, issue:null,
  profile:{id:"3394d324e6404501876865da3bba284e",name:"_sp0x3I_",head:null,capes:[],skins:[]},
}

it("only shows Give coins for the active, verified Java owner",()=>{
  const button=(player:Player)=>renderToStaticMarkup(<OwnerCoins player={player} disabled={false}/>)
  for (const label of ["Give coins", "Give everyone", "Remove coins", "Undo gift"])
    expect(button(owner)).toContain(label)
  expect(button({...owner,profile:{...owner.profile,id:"9f1cea93549b4273b43848f3519dc371"}})).toBe("")
  for(const state of [{active:false},{signedIn:false,offlineReady:true},{removing:true},{needsLogin:true},{refreshing:true}])
    expect(button({...owner,...state})).toBe("")
})

it("accepts only Java names and positive integer amounts",()=>{
  expect(giftInput(" River_1 ","50")).toEqual({name:"River_1",coins:50})
  expect(giftInput("a","2147483647")?.coins).toBe(2147483647)
  for(const bad of ["","0","1e4","1.5","-1","2147483648"]) expect(giftInput("Player",bad)).toBeNull()
  for(const bad of ["","a/b","@", "a".repeat(17)]) expect(giftInput(bad,"5")).toBeNull()
})
