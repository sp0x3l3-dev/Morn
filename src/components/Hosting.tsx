import { useEffect, useRef, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { useQuery } from "@tanstack/react-query"
import { Archive, Box, Clock3, Cpu, Database, FolderOpen, HardDrive, Monitor, Play, Plus, RotateCw, Send, Server, Square, Users } from "lucide-react"
import { useDashboard, useRead, usePlay } from "../lib/engine"
import { useUi } from "../lib/store"
import { CopyText, Dialog, stamp, Status } from "./Shared"

const blank = {
  name:"My local server", software:"Vanilla", version:"", port:25565, ram:2048, players:10,
  difficulty:"normal", mode:"survival", motd:"A Morn server", seed:"", pvp:true, whitelist:false,
  flight:false, view:10, simulation:8, spawnProtection:16, backup:true, interval:0,
  task:"save-all", message:"", accepted:false,
}
type Config = typeof blank
type Stats = { state:string; heap:number; disk:number; players:string[]; lines:string[]; started:number; next:number }
type Host = { id:string; config:Config; stats:Stats }
type World = { instance:string; name:string; label:string }
type Hit = { project_id:string; title:string; description:string; author:string }
type Data = {
  list:Host[]; create:string; worlds:World[]; backups:string[]; files:string[]; read:string; search:Hit[]; install:number
  start:null; stop:null; restart:null; command:null; save:null; eula:null; folder:null; archive:null; restore:null
  reset:null; backup:null; import:null; toggle:null; write:null
}
type Action = keyof Data
type Input = Partial<{config:Config; line:string; instance:string; name:string; backup:string; path:string; text:string; project:string; query:string}>
function call<K extends Action>(id:string, op:K, args:Input={}) {
  return invoke<Data[K]>("operate",{request:{action:"host",id,args:{op,...args}}})
}
function usePanel<K extends Action>(id:string,op:K,args:Input={},enabled=true){
  return useQuery({queryKey:["local-host",id,op,args],queryFn:()=>call(id,op,args),enabled,
    refetchInterval:op==="list"?1800:false,refetchIntervalInBackground:false,retry:false})
}
type SendAction=(op:Action,args?:Input)=>Promise<boolean>
function Form({initial,create,submit,busy}:{initial:Config;create:boolean;submit:(config:Config)=>void;busy:boolean}){
  const [c,set]=useState(initial)
  const versions=useRead("versions","",{},create)
  const list=versions.data?.filter(v=>v.type==="release" && /^(?:1\.(?:1[89]|2\d)(?:\.|$)|\d{2}\.)/.test(v.id))??[]
  const version=!create || list.some(v=>v.id===c.version) ? c.version : list[0]?.id||""
  const field=(key:keyof Config,title:string,options?:string[])=> <label>{title}
    {options?<select value={String(c[key])} onChange={e=>set({...c,[key]:e.target.value})}>
      {options.map(v=><option key={v} value={v}>{v[0]!.toUpperCase()+v.slice(1)}</option>)}
    </select>:<input type={typeof c[key]==="number"?"number":"text"} value={String(c[key])}
      onChange={e=>set({...c,[key]:typeof c[key]==="number"?Number(e.target.value):e.target.value})}/>}
  </label>
  const check=(key:keyof Config,title:string)=><label className="row">
    <input type="checkbox" checked={Boolean(c[key])} onChange={e=>set({...c,[key]:e.target.checked})}/>{title}
  </label>
  return <form className="stack" onSubmit={e=>{e.preventDefault();submit({...c,version})}}>
    <div className="pair">{field("name","Server name")}{field("motd","Server list message")}</div>
    {create && <>
      <div className="pair">
        {field("software","Software",["Vanilla","Fabric","Paper"])}
        <label>Minecraft release<select value={version} onChange={e=>set({...c,version:e.target.value})}>
          {list.map(v=><option key={v.id}>{v.id}</option>)}
        </select></label>
      </div>
      <Status query={versions}/>
      <small>{c.software==="Paper"?"For server plugins. Requires a stable Paper build.":c.software==="Fabric"?"For server mods. Some mods also need to be installed on your client.":"Official Minecraft server. Choose Fabric for mods or Paper for plugins."}</small>
    </>}
    <div className="pair">{field("mode","Game mode",["survival","creative","adventure","spectator"])}
      {field("difficulty","Difficulty",["peaceful","easy","normal","hard"])}</div>
    <div className="pair">{field("port","Local port")}{field("players","Player limit")}</div>
    <label>Memory · {c.ram/1024} GB<input type="range" min="1024" max="16384" step="512" value={c.ram}
      onChange={e=>set({...c,ram:Number(e.target.value)})}/></label>
    <details><summary>World settings & access</summary><div className="stack">
      <div className="pair">{field("seed","Seed for a new world")}{field("spawnProtection","Spawn protection")}</div>
      <div className="pair">{field("view","View distance")}{field("simulation","Simulation distance")}</div>
      <div className="row wrap">{check("pvp","PvP")}{check("whitelist","Allowlist")}{check("flight","Allow flight")}</div>
      <small>Add your player in Players before joining with the allowlist turned on.</small>
    </div></details>
    <details><summary>Schedule & backups</summary><div className="stack">
      {check("backup","Back up the world when the server stops")}
      <div className="pair">{field("interval","Minutes between tasks · 0 is off")}{field("task","Repeat",["save-all","backup","restart","say"])}</div>
      {c.task==="say" && field("message","Announcement")}
      <small>Minimum 5 minutes. Scheduled backups stop and restart the server. Morn keeps five automatic backups. Tasks run while this server is online.</small>
    </div></details>
    {create && <>
      <small>Only this computer can join. Morn downloads the server and Java on first start. No port forwarding is needed.</small>
      <button type="button" className="page-link" onClick={()=>void call("","eula").catch(e=>useUi.getState().notify(String(e)))}>Read the Minecraft EULA ↗</button>
      {check("accepted","I have read and agree to the Minecraft EULA.")}
    </>}
    <button disabled={busy || !version || !c.accepted || !c.name.trim()} className="primary" type="submit">
      {create?"Create local server":"Save settings"}</button>
  </form>
}

function Terminal({stats,send}:{stats:Stats;send:SendAction}){
  const [line,type]=useState(""),[filter,search]=useState("")
  const box=useRef<HTMLDivElement>(null),follow=useRef(true)
  useEffect(()=>{const el=box.current;if(el && follow.current)el.scrollTop=el.scrollHeight},[stats.lines,filter])
  return <div className="host-terminal stack">
    <div className="row"><b className="grow">Live console</b><input type="search" aria-label="Filter server output" placeholder="Filter output" value={filter} onChange={e=>search(e.target.value)}/></div>
    <div className="host-log" ref={box} role="log" aria-label="Server messages" onScroll={e=>{
      const el=e.currentTarget;follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<32
    }}>
      {!stats.lines.length && <div className="host-idle"><Server size={32}/><b>Ready when you are</b><span>Start your server to see its activity here.</span></div>}
      {stats.lines.filter(l=>l.toLowerCase().includes(filter.toLowerCase())).map((l,n)=>
        <div key={n} className={/error|failed|exception/i.test(l)?"warning":/warn/i.test(l)?"amber":/Done \(|Morn ·/.test(l)?"good":""}>{l}</div>)}
    </div>
    <form className="row" onSubmit={async e=>{e.preventDefault();if(await send("command",{line}))type("")}}>
      <input className="grow" aria-label="Server command" placeholder="Enter a Minecraft command" disabled={stats.state!=="Online"} value={line} onChange={e=>type(e.target.value)}/>
      <button className="soft" disabled={!line.trim()||stats.state!=="Online"}><Send/> Send</button>
    </form>
  </div>
}
function Players({stats,send}:{stats:Stats;send:SendAction}){
  const [name,set]=useState("")
  return <div className="stack">
    <h3>Online players · {stats.players.length}</h3>
    <div className="row wrap">{stats.players.map(p=><button key={p} className="soft" onClick={()=>set(p)}>{p}</button>)}</div>
    <label>Java username<input value={name} maxLength={16} onChange={e=>set(e.target.value)}/></label>
    <div className="row wrap">{["whitelist add","whitelist remove","op","deop","kick","ban","pardon"].map(cmd=>
      <button className="soft" key={cmd} disabled={!/^[a-z0-9_]{1,16}$/i.test(name)||stats.state!=="Online"} onClick={()=>{
        const line=cmd+" "+name
        if(window.confirm("Run “"+line+"” on this server?"))void send("command",{line})
      }}>{cmd}</button>)}</div>
    <small>These commands require a running server. See Console for results. Operator access gives the player administrative commands in this world.</small>
  </div>
}
function Worlds({id,send,blocked}:{id:string;send:SendAction;blocked:boolean}){
  const backups=usePanel(id,"backups"),worlds=usePanel(id,"worlds")
  async function change(op:"backup"|"restore"|"import"|"reset",args:Input={}){
    if(op!=="backup" && !window.confirm("Replace the server world? Morn will back up the current saved world first."))return
    if(await send(op,args))await backups.refetch()
  }
  return <div className="stack">
    <div className="row wrap"><h3 className="grow">World backups</h3>
      <button className="soft" disabled={blocked} onClick={()=>void change("backup")}><Database/> Back up</button>
      <button className="soft" disabled={blocked} onClick={()=>void change("reset")}>New world</button>
    </div>
    <small>Stop the server before modifying worlds. Backups contain the saved world and its dimensions. A new world uses the seed in Settings.</small>
    <Status query={backups}/>
    {backups.data?.map(key=><div className="row" key={key}>
      <span className="grow">{stamp(Number(key.split("-")[1]))} · {key.includes("-auto-")?"Automatic":"Manual"}</span>
      <button disabled={blocked} className="soft" onClick={()=>void change("restore",{backup:key})}>Restore</button></div>)}
    <h3>Copy a world from a matching instance</h3>
    <Status query={worlds}/>
    {!worlds.data?.length && <small>No local saves for this Minecraft version.</small>}
    {worlds.data?.map(w=><div className="row" key={w.instance+w.name}><span className="grow">{w.name} · {w.label}</span>
      <button className="soft" disabled={blocked} onClick={()=>void change("import",{name:w.name,instance:w.instance})}>Copy to server</button></div>)}
  </div>
}
function Files({id,send,blocked}:{id:string;send:SendAction;blocked:boolean}){
  const files=usePanel(id,"files")
  const [path,edit]=useState(""),[text,change]=useState("")
  const notify=useUi(s=>s.notify)
  async function open(p:string){
    try{const value=await call(id,"read",{path:p});edit(p);change(value)}catch(e){notify(String(e))}
  }
  if(path)return <div className="stack"><b>{path}</b>
    <textarea spellCheck={false} className="host-edit" readOnly={path.startsWith("logs/")} value={text} onChange={e=>change(e.target.value)}/>
    <div className="row"><button className="soft" onClick={()=>edit("")}>Back</button>
      {!path.startsWith("logs/") && <button className="primary" disabled={blocked} onClick={async()=>{if(await send("write",{path,text})) edit("")}}>Save</button>}</div>
  </div>
  return <div className="stack">
    <div className="row"><h3 className="grow">Configuration & logs</h3><button className="soft" onClick={()=>void send("folder")}><FolderOpen/>Open folder</button></div>
    <small>Settings manages server.properties. You can edit text configs up to 512 KB here when the server is stopped.</small>
    <Status query={files}/>
    {files.data?.map(p=>{
      const jar=/\.jar(\.disabled)?$/.test(p)
      return <div key={p} className="row"><code className="grow break-all">{p}</code>
        <button className="soft" disabled={jar&&blocked} onClick={async()=>{
          if(!jar)return open(p)
          if(await send("toggle",{path:p}))await files.refetch()
        }}>{jar?p.endsWith(".disabled")?"Enable":"Disable":"View"}</button></div>
    })}
  </div>
}
function Addons({id,send,blocked}:{id:string;send:SendAction;blocked:boolean}){
  const [draft,set]=useState(""),[query,search]=useState("")
  const hits=usePanel(id,"search",{query})
  return <div className="stack">
    <form className="row" onSubmit={e=>{e.preventDefault();search(draft.trim())}}>
      <input className="grow" aria-label="Search Modrinth" value={draft} onChange={e=>set(e.target.value)} placeholder="Search Modrinth"/>
      <button className="soft">Search</button>
    </form>
    <Status query={hits}/>
    {hits.data?.length===0 && <small>No matches for this server software and Minecraft release.</small>}
    {hits.data?.map(h=><div className="row" key={h.project_id}><div className="grow">
      <b>{h.title}</b> <small>by {h.author}</small><p className="desc">{h.description}</p></div>
      <button className="soft" disabled={blocked} onClick={()=>{
        if(window.confirm("Install "+h.title+" and its required dependencies? Add-ons run code on this computer. Only install software you trust."))void send("install",{project:h.project_id})
      }}>Install</button></div>)}
  </div>
}
function Meter({title,value,level,icon}:{title:string;value:string;level:number;icon:React.ReactNode}){
  return <div className="host-meter"><span>{icon}{title}</span><b>{value}</b>
    <div><i style={{width:Math.min(100,Math.max(0,level))+"%"}}/></div>
  </div>
}
const tabs=["Console","Players","Worlds","Files","Add-ons","Settings"]
function Panel({host,send,busy}:{host:Host;send:SendAction;busy:boolean}){
  const {config:c,id,stats:s}=host
  const [tab,set]=useState("Console")
  const play=usePlay()
  const list=useDashboard().data?.instances.filter(i=>i.version===c.version)??[]
  const [instance,select]=useState("")
  const selected=list.find(i=>i.id===instance)??list[0]
  const address="127.0.0.1:"+c.port
  const online=s.state==="Online", stopped=s.state==="Offline"||s.state==="Error"
  const blocked=busy||!stopped
  const elapsed=s.started?Math.max(0,Math.floor(Date.now()/1000)-s.started):0
  return <div className="stack">
    <div className="row wrap">
      <span className={"host-state "+(online?"good":s.state==="Error"?"warning":"")}>● {s.state}</span>
      <small className="grow">{c.software} · {c.version}</small>
      <button className="primary" disabled={blocked} onClick={()=>{set("Console");void send("start")}}><Play/>Start</button>
      <button className="soft" disabled={busy||!online} onClick={()=>void send("restart")}><RotateCw/>Restart</button>
      <button className="soft" disabled={busy||(!online && s.state!=="Starting")} onClick={()=>void send("stop")}><Square/>Stop</button>
    </div>
    <div className="host-nav">{tabs.filter(t=>t!=="Add-ons"||c.software!=="Vanilla").map(t=>
      <button key={t} aria-pressed={t===tab} onClick={()=>set(t)}>{t}</button>)}</div>
    {tab==="Console" && <>
      <div className="host-grid">
        <Terminal stats={s} send={send}/>
        <aside className="host-stats">
          <Meter icon={<Clock3/>} title="Uptime" value={Math.floor(elapsed/3600)+"h "+Math.floor(elapsed/60)%60+"m "+elapsed%60+"s"} level={online?100:0}/>
          <Meter icon={<Users/>} title="Players" value={s.players.length+" / "+c.players} level={s.players.length/c.players*100}/>
          <Meter icon={<Cpu/>} title="Java heap · last GC" value={(s.heap||"–")+" / "+c.ram+" MB"} level={s.heap/c.ram*100}/>
          <div className="host-meter"><span><HardDrive/>Server files</span><b>{s.disk?(s.disk/1048576).toFixed(1)+" MB":"–"}</b></div>
        </aside>
      </div>
      {s.next>0 && <small>Next scheduled task · {c.task} · {stamp(s.next)}</small>}
      <div className="row wrap"><code className="select-text">{address}</code><CopyText value={address}/>
        {selected?<><select className="grow" aria-label="Join with instance" value={selected.id} onChange={e=>select(e.target.value)}>
          {list.map(i=><option key={i.id} value={i.id}>{i.name} · {i.loader}</option>)}</select>
          <button className="soft" disabled={!online} onClick={()=>play(selected,"server:"+address)}><Box/>Join</button></>:
          <small>Create a {c.version} instance to join.</small>}
      </div>
    </>}
    {tab==="Players" && <Players stats={s} send={send}/>}
    {tab==="Worlds" && <Worlds id={id} send={send} blocked={blocked}/>}
    {tab==="Files" && <Files id={id} send={send} blocked={blocked}/>}
    {tab==="Add-ons" && <Addons id={id} send={send} blocked={blocked}/>}
    {tab==="Settings" && <>
      {!stopped && <small>Stop the server to save changes.</small>}
      <Form initial={c} create={false} busy={blocked} submit={config=>void send("save",{config})}/>
      <button className="soft danger" disabled={blocked} onClick={()=>{
        if(window.confirm("Archive this server? Its files will stay in the local-servers archive folder."))void send("archive")
      }}><Archive/>Archive server</button>
    </>}
  </div>
}

export function Hosting(){
  const [id,select]=useState(""),[create,show]=useState(false),[busy,wait]=useState(false)
  const [error,fail]=useState("")
  const servers=usePanel(id,"list")
  const dashboard=useDashboard()
  const notify=useUi(s=>s.notify)
  const list=servers.data??[]
  const host=list.find(h=>h.id===id)??list[0]
  useEffect(()=>{if(host && id!==host.id)select(host.id)},[id,host])
  const send:SendAction=async(op,args={})=>{
    if(busy)return false
    if(dashboard.data?.job && ["start","import","install"].includes(op)){
      fail("Finish the active game or download first.");return false
    }
    wait(true);fail("")
    try{
      const value=await call(host?.id??"",op,args)
      if(op==="create"){select(String(value));show(false)}
      if(op==="install")notify(value?"Installed "+value+" server files.":"Already installed.")
      if(op==="save")notify("Local server settings saved.")
      if(op==="archive")select("")
      await servers.refetch()
      return true
    }catch(e){fail(String(e));return false}finally{wait(false)}
  }
  let port=25565
  while(list.some(h=>h.config.port===port))port++
  return <section className="box stack hosting">
    <div className="row wrap">
      <Monitor size={20} color="var(--active)"/><h2 className="grow">Host locally</h2>
      {list.length>0 && <select disabled={busy} aria-label="Local server" value={host?.id} onChange={e=>{select(e.target.value);fail("")}}>
        {list.map(h=><option key={h.id} value={h.id}>{h.config.name}</option>)}</select>}
      <button className="soft" disabled={busy} onClick={()=>{fail("");show(true)}}><Plus/>New server</button>
    </div>
    <Status query={servers}/>
    {error && !create && <p role="alert" className="warning">{error}</p>}
    {busy && <small role="status">{dashboard.data?.job?.[1].label||"Working on this server…"}</small>}
    {host?<Panel key={host.id} host={host} send={send} busy={busy}/>:servers.data &&
      <div className="host-hero">
        <h2>Your own Minecraft server</h2><p>Run Vanilla, Fabric or Paper on this PC. Morn handles Java, server files and backups.</p>
        <button className="primary" onClick={()=>show(true)}>Create a server</button>
      </div>}
    <small>Only on this computer · Online authentication required · Keep Morn running while hosting.</small>
    {create && <Dialog title="New local server" close={()=>{if(!busy)show(false)}}>
      {error && <p className="warning">{error}</p>}
      <Form initial={{...blank,port,version:list.length?"":dashboard.data?.instances[0]?.version??""}} create busy={busy}
        submit={config=>void send("create",{config})}/>
    </Dialog>}
  </section>
}
