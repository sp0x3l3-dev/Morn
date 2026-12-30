import models from "../../companion/locker.json"
import type { Fit } from "./engine"

export const closet = models
export const emptyFit: Fit = { wheel: [0,1,2,3,4,5,96,88], gear: [] }
export const bannerIndex = 37
export const goldfishIndex = 36
export function retainedItem(id:number) {
  return Number.isInteger(id) && (closet[id]?.group==="Cloaks" || id===goldfishIndex)
}
export function ownsItem(id:number,owner:boolean) {
  return retainedItem(id) && (id!==bannerIndex || owner)
}
export function chooseItem(gear:number[],n:number) {
  const kept=gear.filter(retainedItem)
  if(!retainedItem(n))return kept
  const rest=kept.filter(i=>closet[i]?.slot!==closet[n]?.slot)
  return kept.includes(n)?rest:[...rest,n]
}
export const ownsBanner = (id:string) => id.replaceAll("-","").toLowerCase()==="ee9f25a8443d46ab893e7906168659fe"
export function displayedGear(fit:Fit,owner:boolean) {
  const gear=fit.gear.filter(n=>ownsItem(n,false))
  return owner && fit.banner ? chooseItem(gear,bannerIndex) : gear
}
export function equipItem(fit:Fit,n:number,owner:boolean):Fit {
  if(!ownsItem(n,owner))return fit
  if(n===bannerIndex)return {...fit,banner:!fit.banner}
  if(owner && fit.banner && closet[n]!.slot==="back"){
    return {...fit,banner:false,gear:fit.gear.includes(n)?fit.gear:chooseItem(fit.gear,n)}
  }
  return {...fit,gear:chooseItem(fit.gear,n)}
}
export function cloth(id:number){
  return new URL(`../../companion/art/cloth${id}.png`,import.meta.url).href
}
