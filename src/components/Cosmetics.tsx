import { useState } from "react"
import { Check, RotateCcw, Search } from "lucide-react"
import { closet, cloth, bannerIndex, ownsItem } from "../lib/locker"
import type { Fit } from "../lib/engine"

const groups=["All items",...new Set(closet.map(item=>item.group))]
type Box=[number,number,number,number,number,number,number,number,number]

// Project the same cuboids used by the player renderer into the gallery.
// Printed surfaces use the actual animated atlas.
export function Thumbnail({index}:{index:number}){
  const model=closet[index]!
  const back=model.slot==="back"
  const boxes=(model.boxes as Box[]).slice().sort((a,b)=>(a[2]-b[2])*(back?1:-1))
  const points=boxes.map(([x,y,z,w,h,d,rgb,,print])=>{
    const left=(back?-x:x)+z*.35-w/2,top=-y+(back?-z:z)*.2-h/2
    return {left,top,w,h,depth:d*.34,rgb,print}
  })
  const x=Math.min(...points.map(p=>p.left-p.depth)),y=Math.min(...points.map(p=>p.top-p.depth))
  const w=Math.max(...points.map(p=>p.left+p.w+p.depth))-x,h=Math.max(...points.map(p=>p.top+p.h))-y
  return <svg className="locker-thumb" aria-hidden="true" viewBox={[-w/2,-h/2,w,h].join(" ")}>
    <g transform={`translate(${-x-w/2} ${-y-h/2}) skewY(7) scale(.87 .86)`}>
      {points.map(({left,top,w,h,depth:d,rgb,print},i)=>
        <g key={i} transform={`translate(${left} ${top})`} fill={"#"+rgb.toString(16).padStart(6,"0")}>
          <path d={`M0 0l${d} ${-d*.65}h${w}l${-d} ${d*.65}z`}/>
          <path d={`M0 0l${d} ${-d*.65}h${w}l${-d} ${d*.65}z`} fill="#fff" opacity=".28"/>
          <path d={`M${w} 0l${d} ${-d*.65}v${h}l${-d} ${d*.65}z`} style={{filter:"brightness(.68)"}}/>
          <rect width={w} height={h}/>
          {print>=0&&<svg width={w} height={h} viewBox="0 0 80 128" overflow="hidden" preserveAspectRatio="none">
            <image href={cloth(print)} width={80} height={print<5?128:2048} className={print<5?"":"film"}/>
          </svg>}
        </g>)}
    </g>
  </svg>
}

export function Cosmetics({fit,owner,unlocks,chosen,choose,save,blocked,enabled}:{
  fit:Fit;owner:boolean;unlocks:number;chosen:number;choose:(n:number)=>void;save:()=>void;blocked:boolean;enabled:boolean
}){
  const [group,category]=useState(groups[0]!)
  const [term,search]=useState("")
  const [sort,order]=useState(false)
  const current=closet[chosen]
  const available=closet.map((item,i)=>({...item,i})).filter(m=>ownsItem(m.i,owner,unlocks))
  if(owner)available.unshift(...available.splice(bannerIndex,1))
  const filtered=available.filter(m=>(group===groups[0]||m.group===group)
    &&(m.name+" "+m.slot).toLowerCase().includes(term.trim().toLowerCase()))
  if(sort)filtered.sort((a,b)=>a.name.localeCompare(b.name))
  const wearing=fit.gear.includes(chosen)
  return <div className="locker-grid">
    <nav aria-label="Locker categories">{groups.map(g=><button key={g} aria-pressed={group===g}
      onClick={()=>category(g)}>{g}<small>{g===groups[0]?available.length:available.filter(c=>c.group===g).length}</small></button>)}</nav>
    <section className="stack">
      <div className="row">
        <label className="locker-search"><Search size={15}/><input placeholder="Search locker" aria-label="Search cosmetics" value={term}
          onChange={e=>search(e.target.value)}/></label>
        <button className="soft" aria-pressed={sort} onClick={()=>order(!sort)}>A–Z</button>
      </div>
      <div className="locker-tiles">
        {filtered.map(({name,i})=><button key={i} aria-pressed={chosen===i} title={name} onClick={()=>choose(i)}>
          <Thumbnail index={i}/><span>{name}</span>
          {fit.gear.includes(i)&&<i aria-label="Equipped"><Check size={12}/></i>}
        </button>)}
        {!filtered.length&&<small>No matching items</small>}
      </div>
      {current?<div className="stack">
        <div className="section-line"><b>{current.name}</b>
          <button className="back" onClick={()=>choose(-1)}><RotateCcw size={14}/> Reset preview</button></div>
        {chosen===bannerIndex&&<small>Owner banner · Glowing crown on lavender fabric. Unequip to restore your previous back item.</small>}
        <button className="primary" disabled={blocked} onClick={save}>{wearing?"Unequip":"Equip"}</button>
      </div>:<small>Pick an item to try it on. Drag the model to rotate.</small>}
      <small>{enabled?"Local to this instance. The companion loads changes at launch.":"Enable Morn Companion under In game to wear these items in Fabric 26.3."}</small>
    </section>
  </div>
}
