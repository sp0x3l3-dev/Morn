import { useState, useId } from "react"
import { Check, RotateCcw, Search } from "lucide-react"
import { closet, cloth, bannerIndex, ownsItem } from "../lib/locker"
import { sculptKind } from "../lib/cosmeticGeometry"
import { licensedItems } from "../lib/licensedModels"
import type { Fit, LiveItem } from "../lib/engine"

const groups=["All items","Cloaks","Pets"]
type Box=[number,number,number,number,number,number,number,number,number]

// Project sculpted silhouettes and shaded material highlights into the gallery.
// Printed surfaces use the actual animated atlas.
export function Thumbnail({index}:{index:number}){
  const model=closet[index]!
  const lighting=useId()
  const licensed=licensedItems[index]
  if(licensed)return <svg className="locker-thumb" aria-hidden="true" viewBox="0 0 128 128"><image href={"data:image/png;base64,"+licensed.thumb} width="128" height="128"/></svg>
  const back=model.slot==="back"
  const boxes=(model.boxes as Box[]).slice().sort((a,b)=>(a[2]-b[2])*(back?1:-1))
  const points=boxes.map(([x,y,z,w,h,d,rgb,channel,print])=>{
    if(model.bone==="suit"){
      x+=channel===12?-5:channel===13?5:channel===14?-2:channel===15?2:0
      y-=channel>=14?12:channel>=12?2:0
    }
    const left=(back?-x:x)+z*.35-w/2,top=-y+(back?-z:z)*.2-h/2
    return {left,top,w,h,depth:d*.34,rgb,print,kind:sculptKind(model,w,h,d,print)}
  })
  const x=Math.min(...points.map(p=>p.left-p.depth)),y=Math.min(...points.map(p=>p.top-p.depth))
  const w=Math.max(...points.map(p=>p.left+p.w+p.depth))-x,h=Math.max(...points.map(p=>p.top+p.h))-y
  return <svg className="locker-thumb" aria-hidden="true" viewBox={[-w/2,-h/2,w,h].join(" ")}>
    <defs><linearGradient id={lighting} x1="0" y1="0" x2="1" y2="1"><stop stopColor="white" stopOpacity=".34"/><stop offset=".43" stopColor="white" stopOpacity=".04"/><stop offset="1" stopColor="#050616" stopOpacity=".48"/></linearGradient></defs>
    <g transform={`translate(${-x-w/2} ${-y-h/2}) skewY(7) scale(.87 .86)`}>
      {points.map(({left,top,w,h,depth:d,rgb,print,kind},i)=>
        <g key={i} transform={`translate(${left} ${top})`} fill={"#"+rgb.toString(16).padStart(6,"0")}>
          {kind==="gem"?<><path d={`M${w/2} 0L${w} ${h/2} ${w/2} ${h} 0 ${h/2}Z`}/><path d={`M${w/2} 0L${w/2} ${h} 0 ${h/2}Z`} fill="#fff" opacity=".28"/></>:
            kind==="ring"?<ellipse cx={w/2} cy={h/2} rx={w*.39} ry={h*.39} fill="none" stroke={"#"+rgb.toString(16).padStart(6,"0")} strokeWidth={Math.min(w,h)*.22}/>:
            kind==="organic"?<><ellipse cx={w/2+d*.15} cy={h/2-d*.12} rx={w/2+d*.15} ry={h/2}/><ellipse cx={w/2+d*.15} cy={h/2-d*.12} rx={w/2+d*.15} ry={h/2} fill={`url(#${lighting})`}/></>:
            kind==="feather"?<><path d={`M${w/2} 0Q${w*1.1} ${h*.15} ${w/2} ${h}Q${-w*.1} ${h*.15} ${w/2} 0Z`}/><path d={`M${w/2} 0Q${w*1.1} ${h*.15} ${w/2} ${h}Q${-w*.1} ${h*.15} ${w/2} 0Z`} fill={`url(#${lighting})`}/></>:
            <><rect x={d*.45} y={-d*.35} width={w} height={h} rx={Math.min(w,h)*.23} opacity=".7"/><rect width={w} height={h} rx={Math.min(w,h)*(kind==="panel"?.05:.24)}/><rect width={w} height={h} rx={Math.min(w,h)*.24} fill={`url(#${lighting})`}/></>}
          {print>=0&&<svg width={w} height={h} viewBox="0 0 80 128" overflow="hidden" preserveAspectRatio="none">
            <image href={cloth(print)} width={80} height={print<5?128:2048} className={print<5?"":"film"}/>
          </svg>}
        </g>)}
    </g>
  </svg>
}

type Extras = {
  items: LiveItem[]
  selected: string
  equipped: (item:LiveItem)=>boolean
  pick: (item:LiveItem|null)=>void
  toggle: ()=>void
  signedIn: boolean
  disabled: boolean
}

export function Cosmetics({fit,owner,chosen,choose,save,blocked,enabled,extras}:{
  extras?: Extras
  fit:Fit;owner:boolean;chosen:number;choose:(n:number)=>void;save:()=>void;blocked:boolean;enabled:boolean
}){
  const [group,category]=useState(groups[0]!)
  const [term,search]=useState("")
  const [sort,order]=useState(false)
  const current=closet[chosen]
  const builtIn=closet.map((item,i)=>({...item,i})).filter(m=>ownsItem(m.i,owner))
  if(owner){const index=builtIn.findIndex(m=>m.i===bannerIndex);if(index>=0)builtIn.unshift(...builtIn.splice(index,1))}
  // Preserve the two storage formats: instance IDs for built-ins, profile UUIDs for downloaded items.
  const regular=(extras?.items??[]).filter(item=>!item.creator)
  const selected=regular.find(item=>item.id===extras?.selected)
  const available=[...builtIn,...regular.map(item=>({
    name:item.name,slot:item.model?"pet":"back",group:item.model?"Pets":"Cloaks",item,
  }))]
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
        {filtered.map(entry=>{
          if("item" in entry){
            const {item}=entry
            return <button key={item.id} aria-pressed={selected===item} title={item.name} onClick={()=>extras?.pick(item)}>
              <img className="locker-thumb" style={{objectFit:"contain"}} src={item.image} alt=""/>
              <span>{item.name}</span>
              {extras?.equipped(item)&&<i aria-label="Equipped"><Check size={12}/></i>}
            </button>
          }
          const {name,i}=entry
          return <button key={i} aria-pressed={chosen===i} title={name} onClick={()=>choose(i)}>
            <Thumbnail index={i}/><span>{name}</span>
            {fit.gear.includes(i)&&<i aria-label="Equipped"><Check size={12}/></i>}
          </button>
        })}
        {!filtered.length&&<small>No matching items</small>}
      </div>
      {selected&&extras?<div className="stack">
        <div className="section-line"><b>{selected.name}</b>
          <button className="back" onClick={()=>extras.pick(null)}><RotateCcw size={14}/> Reset preview</button></div>
        <button className="primary" disabled={extras.signedIn&&extras.disabled} onClick={extras.toggle}>
          {!extras.signedIn?"Sign in to equip":extras.equipped(selected)?"Unequip":"Equip"}
        </button>
      </div>:current?<div className="stack">
        <div className="section-line"><b>{current.name}</b>
          <button className="back" onClick={()=>choose(-1)}><RotateCcw size={14}/> Reset preview</button></div>
        {chosen===bannerIndex&&<small>Owner banner · Glowing crown on lavender fabric. Unequip to restore your previous back item.</small>}
        <button className="primary" disabled={blocked} onClick={save}>{wearing?"Unequip":"Equip"}</button>
      </div>:<small>Pick an item to try it on. Drag the model to rotate.</small>}
      <small>{selected?"Saved to this profile. Morn Companion loads it next time you start Minecraft.":enabled?"Local to this instance. Companion loads changes on compatible launches. Check In game for setup.":"Enable Morn Companion under In game to wear these items in supported Fabric versions."}</small>
    </section>
  </div>
}
