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
export function wheelPages(fit: Fit, group:string) {
  const ids=group==="Favourites"?fit.wheel:dances.flatMap((d,i)=>d.group===group?[i]:[])
  return Array.from({length:Math.ceil(ids.length/8)},(_,i)=>ids.slice(i*8,i*8+8))
}
export function cloth(id:number){
  return new URL(`../../companion/art/cloth${id}.png`,import.meta.url).href
}

export function assignSlot(wheel:number[],slot:number,emote:number){
  const next=wheel.slice()
  const from=next.indexOf(emote)
  if(from>=0)next[from]=wheel[slot]!
  next[slot]=emote
  return next
}
