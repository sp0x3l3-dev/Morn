import models from "../../companion/locker.json"
import type { Fit } from "./engine"

export const closet = models
export const emptyFit: Fit = { wheel: [0,1,2,3,4,5,96,88], gear: [] }
export function chooseItem(gear: number[], n: number) {
  const rest=gear.filter(i=>closet[i]!.slot!==closet[n]!.slot)
  return gear.includes(n)?rest:[...rest,n]
}
export const bannerIndex = 37
export const shopStart = bannerIndex+1
export const shopEnd = 42
export const bundles = ["Aurora","Ember","Meadow","Orbit","Dusk","Tide"].map((name,i)=>({name,gear:[0,1,2,4,5,6,7].map(offset=>shopEnd+i*8+offset)}))
export function applyBundle(fit:Fit,gear:number[]):Fit {
  return {...fit,banner:false,gear:[...fit.gear.filter(n=>!gear.some(id=>closet[n]?.slot===closet[id]?.slot)),...gear]}
}
export function ownsItem(id:number,owner:boolean,unlocks=0) {
  return id>=0 && id<closet.length && (owner || id<bannerIndex || id>=shopEnd ||
    (id>=shopStart && id<shopEnd && (unlocks & (1<<(id-shopStart)))!==0))
}
export const ownsBanner = (id:string) => id.replaceAll("-","").toLowerCase()==="ee9f25a8443d46ab893e7906168659fe"
export function displayedGear(fit:Fit,owner:boolean) {
  return owner && fit.banner ? chooseItem(fit.gear,bannerIndex) : fit.gear
}
export function equipItem(fit:Fit,n:number,owner:boolean):Fit {
  if(n===bannerIndex)return owner?{...fit,banner:!fit.banner}:fit
  if(owner && fit.banner && closet[n]!.slot==="back"){
    return {...fit,banner:false,gear:fit.gear.includes(n)?fit.gear:chooseItem(fit.gear,n)}
  }
  return {...fit,gear:chooseItem(fit.gear,n)}
}
export function cloth(id:number){
  return new URL(`../../companion/art/cloth${id}.png`,import.meta.url).href
}
