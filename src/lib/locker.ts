import dances from "../../companion/dances.json"
import models from "../../companion/locker.json"
import type { Fit } from "./engine"

export const routines = dances
export const closet = models.slice(0,-2)
export const instruments = { drums: models.at(-2)!, keys: models.at(-1)! }
export const categories = ["Favourites", ...new Set(dances.map(r=>r.group))]
export const emptyFit: Fit = { wheel: [0,1,2,3,4,5,96,88], gear: [] }
export function chooseItem(gear: number[], n: number) {
  const rest=gear.filter(i=>closet[i]!.slot!==closet[n]!.slot)
  return gear.includes(n)?rest:[...rest,n]
}
export const bannerIndex = 37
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
export const wheelCategories=["Favourites","All emotes","Emotecraft",...categories.slice(1)]
export function resolvedSlots(fit:Fit) {
  return fit.wheel.map((id,slot)=>{
    const uuid=fit.pins?.[slot]
    const i=uuid?fit.installed?.findIndex(row=>row.id===uuid)??-1:-1
    return i<0?id:dances.length+i
  })
}
export function equipSlot(fit:Fit,slot:number,n:number): Fit {
  const pin=fit.installed?.[n-dances.length]?.id
  if(n<0 || (!pin && !dances[n]))return fit
  const wheel=fit.wheel.slice()
  const pins=wheel.map((_,i)=>fit.pins?.[i]??null)
  const previous=resolvedSlots(fit).indexOf(n)
  if(previous>=0 && previous!==slot){
    wheel[previous]=wheel[slot]!
    pins[previous]=pins[slot]!
  }
  pins[slot]=pin??null
  if(!pin)wheel[slot]=n
  return {...fit,wheel,pins}
}
export function wheelPages(fit: Fit, group:string) {
  const ids=group==="Favourites"?resolvedSlots(fit):
    dances.flatMap((d,i)=>group==="All emotes"||d.group===group?[i]:[])
  if(group==="All emotes"||group==="Emotecraft")fit.installed?.forEach((_,i)=>ids.push(dances.length+i))
  return Array.from({length:Math.max(1,Math.ceil(ids.length/8))},(_,i)=>ids.slice(i*8,i*8+8))
}
export function cloth(id:number){
  return new URL(`../../companion/art/cloth${id}.png`,import.meta.url).href
}
