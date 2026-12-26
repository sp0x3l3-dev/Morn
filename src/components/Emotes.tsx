import { useEffect, useState } from "react"
import { Check, Download, Gamepad2, Keyboard, Square, Volume2, VolumeX, RefreshCw } from "lucide-react"
import { equipSlot, resolvedSlots, wheelCategories, routines as catalog, wheelPages } from "../lib/locker"
import music from "../lib/emoteMusic.json"
import type { Fit } from "../lib/engine"
import { run, useDashboard } from "../lib/engine"
import { useUi } from "../lib/store"

function Figure({ index }: { index: number }) {
  const dance=catalog[index]!
  const a=dance.poses[1+index%(dance.poses.length-2)]!
  const limb=(j:number)=>{
    const arm=j<2, side=j%2?1:-1
    const theta = Math.PI/180
    let x=20+side*(arm?6:2.4), y=arm?15:26
    let pitch=a[arm?1+2*j:5+j]!*theta
    const roll=(arm?a[2+2*j]!:0)*theta
    let path="M"+x+" "+y
    for(let k=0;k<2;k++){
      x+=6*(Math.sin(roll)*Math.cos(pitch)+.5*Math.sin(pitch))
      y+=6*(Math.cos(roll)*Math.cos(pitch)-.17*Math.sin(pitch))
      path+=" L"+x+" "+y
      pitch+=a[9+j]!*theta
    }
    return <path key={j} d={path} stroke={j%2?"currentColor":"#8796ab"}/>
  }
  return <svg viewBox="0 0 40 42" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="4.1" strokeLinejoin="bevel">
    <path strokeWidth="8" d="M20 13V26"/><path strokeWidth="9" d="M20 3.5V12"/>
    <path stroke="#171924" strokeWidth="1.5" d="M16 8h2m3 0h2"/>
    {[0,1,2,3].map(limb)}
    {dance.prop==="keys"&&<><path d="M8 38L32 24M8 24L32 38" strokeWidth="2"/>
      <path d="M2 23H38" stroke="#ce1746"/><path d="M4 22H36" stroke="white" strokeDasharray="2 1" strokeWidth="2"/>
      <path d={`M11 17v${a[14]?5:2} M29 17v${a[15]?5:2}`} strokeWidth="3"/></>}
    {dance.prop==="drums"&&<>
      <path d={`M12 17l-4 ${a[14]?3:-6} M28 17l4 ${a[15]?3:-6}`} strokeWidth="1.5" stroke="#f5cc89"/><path stroke="#10a7da" strokeWidth="8" d="M4 23H36"/>
      <rect x="14" y="25" width="12" height="12" fill="#fff" stroke="#ab7642" strokeWidth="2"/>
      <path d="M4 37V16M36 37V16" strokeWidth="1.7"/></>}
  </svg>
}

function Music({active}:{active:number}){
  const [muted,mute]=useState(()=>localStorage.getItem("morn:emote-mute")==="yes")
  const [failed,fail]=useState(false)
  const key=music.tracks[active] as keyof typeof music.audio | null | undefined
  useEffect(()=>{
    fail(false)
    if(!key||muted)return
    const bytes=Uint8Array.from(atob(music.audio[key]),c=>c.charCodeAt(0))
    const url=URL.createObjectURL(new Blob([bytes],{type:"audio/ogg"}))
    const sound=new Audio(url)
    sound.loop=true
    sound.volume=.65
    let alive=true
    sound.play().catch(()=>{if(alive)fail(true)})
    return ()=>{
      alive=false
      sound.pause()
      sound.removeAttribute("src")
      sound.load()
      URL.revokeObjectURL(url)
    }
  },[active,key,muted])
  return <div className="section-line">
    <small aria-live="polite">{failed?"Audio unavailable":muted?"Preview muted":key?
      ({pulse:"Pulse · House",groove:"Groove · Disco",keys:"Keys · Piano",drums:"Drums · Breakbeat"})[key]:
      active>=0?"Silent emote":"Music for dances and instruments"}</small>
    <button className="soft" aria-label="Preview music" aria-pressed={!muted}
      onClick={()=>{mute(!muted);localStorage.setItem("morn:emote-mute",muted?"no":"yes")}}>
      {muted?<VolumeX size={14}/>:<Volume2 size={14}/>}{muted?"Muted":"Music"}
    </button>
  </div>
}

export function Emotes({ refresh, active, select, instance, fit, saving, save }: {
  refresh:()=>void;active:number; select:(index:number)=>void;instance:string;fit:Fit;saving:boolean;save:(next:Fit)=>Promise<void>
}) {
  const [group,category]=useState("Favourites")
  const [page,go]=useState(0)
  const [search,filter]=useState("")
  const [editing,edit]=useState(false)
  const [slot,assign]=useState(0)
  const [external,pick]=useState("")
  const extras=fit.installed??[]
  const pages=wheelPages(fit,group)
  const shown=Math.min(page,pages.length-1)
  const extraIndex=extras.findIndex(e=>e.id===external)
  const selected=extraIndex<0?active:catalog.length+extraIndex
  function choose(index:number){
    const entry=extras[index-catalog.length]
    pick(entry?.id??"")
    select(entry?-1:index)
  }
  const title=(index:number)=>catalog[index]?.name??extras[index-catalog.length]?.name??""
  const icon=(index:number)=>index<catalog.length?<Figure index={index}/>:<span className="native-emote">{title(index)}</span>
  const matches=catalog.flatMap((d,i)=>(d.name+" "+d.group).toLowerCase().includes(search.trim().toLowerCase())?[i]:[])
  extras.forEach((e,i)=>{
    if((e.name+" Emotecraft").toLowerCase().includes(search.trim().toLowerCase()))matches.push(i+catalog.length)
  })
  const { data: dashboard, refetch } = useDashboard()
  const targets = dashboard?.instances.filter(i => i.loader !== "Vanilla") ?? []
  const { open, notify } = useUi()
  const [pending, wait] = useState(false)
  const [done, saved] = useState("")
  const item = targets.find(i => i.id === instance) ?? targets[0]
  const current = title(selected)
  const eligible = item?.loader === "Fabric" && item.version === "26.3"
  const enabled = Boolean(item && dashboard?.companions?.includes(item.id))
  const blocked = pending || Boolean(dashboard?.job)
  async function install(mode: "pack" | "companion" | "disable") {
    if (!item || blocked) return
    const companion = mode === "companion", disable = mode === "disable"
    const message = disable
      ? "Disable Morn Companion for " + item.name + "? The emote pack, saved coins and other mods will stay."
      : "Install Morn emotes and required mods from Modrinth for " + item.name + "? Mods can run code on this device." +
        (companion ? "\n\nMorn Companion shares up to 64 recent saved skins with this game and its mods at launch. Applying a skin in game sends it to Minecraft after you confirm." : "")
    if (!window.confirm(message)) return
    wait(true)
    try {
      const count = await run("installEmotes", item.id, { companion, disable })
      if (count === undefined) return
      await refetch()
      saved(disable ? "" : item.id)
      notify(disable ? "Companion disabled for the next launch." :
        companion ? "Companion enabled. Relaunch Minecraft and open your inventory." :
        count ? "Emotes added to " + item.name + ". Relaunch Minecraft to use them." : "This instance already has the emote pack.")
    } finally {
      wait(false)
    }
  }
  return <section className="box stack emotes">
    <div className="section-line"><h3>Emote wheel</h3><small>{catalog.length} Morn · {extras.length} Emotecraft</small></div>
    <div className="row">
      <select aria-label="Wheel category" className="grow" value={group} onChange={e=>{category(e.target.value);go(0)}}>
        {wheelCategories.map(c=><option key={c}>{c}</option>)}
      </select>
      {pages.length>1&&<>
        <button className="soft" aria-label="Previous page" onClick={()=>go((shown+pages.length-1)%pages.length)}>‹</button>
        <small>{shown+1}/{pages.length}</small>
        <button className="soft" aria-label="Next page" onClick={()=>go((shown+1)%pages.length)}>›</button>
      </>}
    </div>
    <div className="wheel" role="group" aria-label="Preview an emote">
      {pages[shown]!.map((index,n)=>{
        const angle=n*Math.PI/4,name=title(index)
        return <button key={n} aria-pressed={index===selected} aria-label={(n+1)+". "+name} title={name}
          onClick={()=>{choose(index===selected?-1:index);if(group==="Favourites")assign(n)}}
          style={{left:(50+35*Math.sin(angle))+"%",top:(50-35*Math.cos(angle))+"%"}}>
          {icon(index)}<small style={{left:(50+39*Math.sin(angle))+"%",top:(50-39*Math.cos(angle))+"%"}}>{n+1}</small>
        </button>
      })}
      <div aria-live="polite" className="wheel-center">
        <span className="badge-icon"/>
        {current&&<><b title={current}>{current}</b><button aria-label="Stop emote" onClick={()=>choose(-1)}><Square size={10} fill="currentColor"/>{extraIndex>=0?"Clear":"Stop"}</button></>}
      </div>
    </div>
    {group==="Emotecraft"&&<div className="section-line">
      <small>Open B in Minecraft with Morn Companion, then refresh this list.</small>
      <button className="soft" onClick={refresh} disabled={!eligible||saving} aria-label="Refresh installed emotes"><RefreshCw size={14}/></button>
    </div>}
    {extraIndex>=0?<small>Emotecraft · Equip here and play in Minecraft. No launcher preview.</small>:<Music active={active}/>}
    <button className="wheel-edit" aria-expanded={editing} onClick={()=>edit(!editing)}>{editing?"Close library":"Equip Emotes"}</button>
    {editing&&<div className="stack">
      <input type="search" aria-label="Search emotes" placeholder="Search all emotes or categories" value={search} onChange={e=>filter(e.target.value)}/>
      <div className="locker-tiles emote-tiles">
        {matches.map(i=><button key={i} aria-pressed={selected===i} onClick={()=>choose(i)}>
          {i<catalog.length?<Figure index={i}/>:<Gamepad2/>}<span>{title(i)}</span></button>)}
        {!matches.length&&<small>No matches</small>}
      </div>
      <select aria-label="Favourite slot" value={slot} onChange={e=>assign(Number(e.target.value))}>
        {resolvedSlots(fit).map((id,n)=><option key={n} value={n}>Slot {n+1} · {title(id)}</option>)}
      </select>
      <button className="primary" disabled={!current||saving||pending} onClick={async()=>{
        await save(equipSlot(fit,slot,selected));category("Favourites");go(0)
      }}>{current?"Equip "+current+" in slot "+(slot+1):"Select an emote"}</button>
      {!eligible&&<small>Choose a Fabric 26.3 instance to save wheel changes.</small>}
    </div>}
    <div className="row"><Gamepad2 size={17}/><b>Play in Minecraft</b></div>
    {item ? <>
      {!enabled&&<button className="soft" onClick={() => void install("pack")} disabled={blocked}>
        {done === item.id ? <Check/> : <Download/>}
        {pending ? "Adding emotes…" : done === item.id ? "Emotes added" : "Install 8 classics + Emotecraft"}
      </button>}
      {(eligible || enabled) && <div className="box stack">
        <div className="section-line"><b>Morn Companion</b><small>{enabled ? eligible ? "Enabled" : "Inactive" : "Optional"}</small></div>
        <small>Fabric 26.3 · Click Morn Client in the bottom right of your inventory. Open Locker to wear cosmetics and play all {catalog.length} emotes. Move while dancing. Sneak or attack to stop.</small>
        <small>Shares recent saved skins with this instance at launch. A skin change needs confirmation. Other players may need to rejoin.</small>
        <button className={enabled?"soft":"primary"} disabled={blocked} onClick={() => void install(enabled ? "disable" : "companion")}>
          {enabled ? "Disable companion" : "Install emotes + companion"}
        </button>
      </div>}
      {!eligible && !enabled && <small>For inventory skins, coins and movement during emotes, choose a Fabric 26.3 instance.</small>}
      {dashboard?.job && <small>Finish the current task before installing.</small>}
    </> : <button className="soft" onClick={() => open("create")}>Create a modded instance</button>}
    <small className="key-help"><Keyboard size={15}/>Press <kbd>B</kbd> in game to open the wheel.</small>
    <small>{enabled&&eligible?"Click the category above the wheel to switch lists. Use the arrows to change pages. Native opens Emotecraft. ":"The basic pack uses Emotecraft’s own wheel. "}Change the key under Options → Controls → Key Binds → Open Emote Wheel.</small>
    <small>Other players need compatible emote support. Instruments and joint effects require Morn.</small>
  </section>
}
