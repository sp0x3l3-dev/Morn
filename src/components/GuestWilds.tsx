import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowLeft, Download, Flag, Gamepad2, Mountain, Plus, Save, Trash2, Upload, X } from "lucide-react"
import * as THREE from "three"
import {
  WIDTH, HEIGHT, DEPTH, MAX_WORLDS, block, createWorld, loadWorlds, materials, moveAxis, packWorld,
  place, saveWorlds, setBlock, spawn, target, touches, unpackWorld, visible, type Point, type World,
} from "../lib/guestWorld"
import "../guest.css"

type GameActions = { save: () => void; remove: () => void; place: () => void; focus: () => void; reset: () => void; fly: () => void }
type Save = () => boolean
function WildsGame({ world, save, exit }: { world: World; save: Save; exit: () => void }) {
  const mount = useRef<HTMLDivElement>(null)
  const api = useRef<GameActions | null>(null)
  const saveRef = useRef(save)
  saveRef.current = save
  const [picked,setPicked] = useState(1)
  const selection = useRef(1)
  const [flight,setFlight] = useState(false)
  const [focused,setFocused] = useState(false)
  const [problem,setProblem] = useState("")
  const [location,setLocation] = useState(world.position.map(Math.floor).join(" · "))
  const [look,setLook] = useState("Aim at a block")
  const [saved,setSaved] = useState("Autosaved locally")
  function choose(n:number) { selection.current = n; setPicked(n) }
  function manualSave() { api.current?.save(); setSaved(save() ? "Saved locally" : "Save failed — export your world") }

  useEffect(() => {
    const host=mount.current
    if(!host)return
    let renderer:THREE.WebGLRenderer
    try {
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"})
    } catch {
      setProblem("3D graphics could not start on this device. Update your graphics driver or enable hardware acceleration.")
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65))
    renderer.outputColorSpace=THREE.SRGBColorSpace
    renderer.toneMapping=THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.18
    const canvas=renderer.domElement
    canvas.tabIndex=0
    canvas.setAttribute("aria-label","Wilds 3D world. WASD move, arrow keys look, space jump, F fly, left click remove, right click place.")
    host.appendChild(canvas)
    const scene=new THREE.Scene()
    scene.background=new THREE.Color(0xa5bacb)
    scene.fog=new THREE.Fog(0xa5bacb,30,105)
    const camera=new THREE.PerspectiveCamera(75,1,.06,120)
    camera.rotation.order="YXZ"
    scene.add(new THREE.HemisphereLight(0xe9f5ff,0x71615d,2.0))
    const sun=new THREE.DirectionalLight(0xffdcad,2.4)
    sun.position.set(-30,52,-26)
    scene.add(sun)
    const fill=new THREE.DirectionalLight(0x98d4f9,.65)
    fill.position.set(32,16,20)
    scene.add(fill)
    const box=new THREE.BoxGeometry(1,1,1)
    const palette=materials.map(m=>new THREE.MeshStandardMaterial({
      color:0xffffff,roughness:m.glow ? .48 : .88,metalness:m.glow ? .12 : 0,
      emissive:m.glow,emissiveIntensity:m.glow ? .25 : 0,
    }))
    let meshes:THREE.InstancedMesh[]=[]
    const markerBox=new THREE.BoxGeometry(1.014,1.014,1.014)
    const markerGeometry=new THREE.EdgesGeometry(markerBox);markerBox.dispose()
    const markerMaterial=new THREE.LineBasicMaterial({color:0xffead1,depthTest:true})
    const marker=new THREE.LineSegments(markerGeometry,markerMaterial)
    marker.visible=false
    scene.add(marker)
    const ghostGeometry=new THREE.BoxGeometry(1.008,1.008,1.008)
    const ghostMaterial=new THREE.MeshBasicMaterial({color:0x7fffe0,transparent:true,opacity:.17,depthWrite:false})
    const ghost=new THREE.Mesh(ghostGeometry,ghostMaterial)
    ghost.visible=false
    scene.add(ghost)
    const matrix=new THREE.Matrix4()
    const color=new THREE.Color()
    // Render exposed authored terrain only; underground cells remain editable.
    function rebuild() {
      for(const old of meshes){ scene.remove(old);old.dispose() }
      meshes=[]
      const cells:Point[][]=materials.map(()=>[])
      for(let y=0;y<HEIGHT;y++)for(let z=0;z<DEPTH;z++)for(let x=0;x<WIDTH;x++){
        const m=block(world,x,y,z)
        if(m&&visible(world,x,y,z))cells[m-1]!.push([x,y,z])
      }
      for (let j=0;j<materials.length;j++) {
        const group=cells[j]!
        if(!group.length)continue
        const mesh=new THREE.InstancedMesh(box,palette[j]!,group.length)
        group.forEach(([x,y,z],i)=>{
          matrix.makeTranslation(x+.5,y+.5,z+.5)
          mesh.setMatrixAt(i,matrix)
          const variation=.94+((Math.imul(x+13,73856093)^Math.imul(y+17,19349663)^Math.imul(z+23,83492791))>>>0)%19/100
          color.setHex(materials[j]!.color).multiplyScalar(variation)
          mesh.setColorAt(i,color)
        })
        mesh.instanceMatrix.needsUpdate=true
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
        mesh.computeBoundingSphere()
        meshes.push(mesh)
        scene.add(mesh)
      }
    }
    rebuild()
    let player:Point=[...world.position]
    if(touches(world,player))player=spawn(world)
    let yaw=world.yaw, pitch=world.pitch, dy=0, grounded=false, flying=false, jumpHeld=false
    const pressed=new Set<string>()
    let active=false, dragging=false, dragX=0,dragY=0, moved=false
    const aim=new THREE.Vector3()
    function pointCamera(){
      camera.position.set(player[0],player[1]+1.54,player[2])
      camera.rotation.set(pitch,yaw,0,"YXZ")
      camera.updateMatrixWorld()
    }
    let dirty=false
    function saveNow(){
      const moved=player.some((v,i)=>Math.abs(v-world.position[i]!)>.001)||yaw!==world.yaw||pitch!==world.pitch
      if(!dirty&&!moved)return
      world.position=[...player];world.yaw=yaw;world.pitch=pitch
      world.updated=Date.now()
      dirty=true
      const ok=saveRef.current()
      if(!ok)setSaved("Save failed — export your world")
      else {dirty=false;setSaved("Autosaved locally")}
    }
    function currentHit(){
      pointCamera();camera.getWorldDirection(aim)
      return target(world,[camera.position.x,camera.position.y,camera.position.z],[aim.x,aim.y,aim.z])
    }
    function edit(placing:boolean){
      const hit=currentHit()
      if(!hit)return
      const changed=placing?place(world,player,hit,selection.current):setBlock(world,...hit.cell,0)
      if(changed){dirty=true;rebuild();saveNow()}
    }
    function focus(){
      canvas.focus({preventScroll:true})
      active=true;setFocused(true)
    }
    function lock(){
      focus()
      try{
        if(canvas.requestPointerLock&&document.pointerLockElement!==canvas)
          void Promise.resolve(canvas.requestPointerLock()).catch(()=>{})
      }catch{/* Arrow keys and drag-look work without pointer lock. */}
    }
    function toggleFlight(){
      flying=!flying;dy=0;setFlight(flying)
    }
    function reset(){
      player=spawn(world);dy=0;saveNow();focus()
    }
    api.current={save:saveNow,remove:()=>{edit(false);focus()},place:()=>{edit(true);focus()},focus:lock,reset,fly:()=>{toggleFlight();focus()}}
    function keydown(e:KeyboardEvent){
      if(!active && document.pointerLockElement!==canvas && document.activeElement!==canvas)return
      const key=e.key.toLowerCase()
      if(e.ctrlKey||e.metaKey||e.altKey)return
      if(/^[1-8]$/.test(key)){choose(Number(key));e.preventDefault();return}
      if(key==="f"&&!e.repeat){toggleFlight();e.preventDefault();return}
      if(key==="e"&&!e.repeat){edit(false);e.preventDefault();return}
      if(key==="q"&&!e.repeat){edit(true);e.preventDefault();return}
      if(["w","a","s","d"," ","shift","arrowup","arrowdown","arrowleft","arrowright"].includes(key)){
        pressed.add(key);e.preventDefault()
      }
    }
    function keyup(e:KeyboardEvent){pressed.delete(e.key.toLowerCase())}
    function blur(){pressed.clear();active=false;dragging=false;setFocused(false)}
    function onLock(){if(document.pointerLockElement===canvas){focus();dragging=false}else{pressed.clear();setFocused(document.activeElement===canvas)}}
    function rotate(dx:number,dy:number){yaw-=dx*.0024;pitch=Math.max(-1.52,Math.min(1.52,pitch-dy*.0024))}
    function down(e:PointerEvent){
      if(e.button===2){e.preventDefault();focus();edit(true);return}
      if(e.button!==0)return
      e.preventDefault()
      if(document.pointerLockElement===canvas){edit(false);return}
      focus();dragging=true;dragX=e.clientX;dragY=e.clientY;moved=false
      try{canvas.setPointerCapture(e.pointerId)}catch{}
      lock()
    }
    function mouse(e:PointerEvent){
      if(document.pointerLockElement===canvas){rotate(e.movementX,e.movementY);return}
      if(!dragging)return
      const dx=e.clientX-dragX, dy=e.clientY-dragY
      if(Math.abs(dx)+Math.abs(dy)>1)moved=true
      rotate(dx,dy);dragX=e.clientX;dragY=e.clientY
    }
    function up(e:PointerEvent){
      if(e.button===0&&dragging&&!moved&&document.pointerLockElement!==canvas)edit(false)
      dragging=false
    }
    function menu(e:Event){e.preventDefault()}
    function resize(){
      const width=Math.max(1,host!.clientWidth), height=Math.max(1,host!.clientHeight)
      renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix()
    }
    const observer=new ResizeObserver(resize);observer.observe(host)
    resize()
    window.addEventListener("keydown",keydown)
    window.addEventListener("keyup",keyup)
    window.addEventListener("blur",blur)
    document.addEventListener("pointerlockchange",onLock)
    document.addEventListener("visibilitychange",blur)
    canvas.addEventListener("blur",blur)
    canvas.addEventListener("pointerdown",down)
    canvas.addEventListener("pointermove",mouse)
    canvas.addEventListener("pointerup",up)
    canvas.addEventListener("pointercancel",up)
    canvas.addEventListener("contextmenu",menu)
    let frame=0,last=performance.now(),lastStatus=0,lastSave=last
    function animate(now:number){
      const dt=Math.min(.045,Math.max(0,(now-last)/1000));last=now
      if(pressed.has("arrowleft"))yaw+=dt*1.9
      if(pressed.has("arrowright"))yaw-=dt*1.9
      if(pressed.has("arrowup"))pitch=Math.min(1.52,pitch+dt*1.7)
      if(pressed.has("arrowdown"))pitch=Math.max(-1.52,pitch-dt*1.7)
      const f=Number(pressed.has("w"))-Number(pressed.has("s"))
      const r=Number(pressed.has("d"))-Number(pressed.has("a"))
      const speed=(flying?8:4.5)*dt/(Math.hypot(f,r)||1)
      const dx=(-Math.sin(yaw)*f+Math.cos(yaw)*r)*speed
      const dz=(-Math.cos(yaw)*f-Math.sin(yaw)*r)*speed
      moveAxis(world,player,0,dx);moveAxis(world,player,2,dz)
      if(flying){
        moveAxis(world,player,1,(Number(pressed.has(" "))-Number(pressed.has("shift")))*dt*5.5)
      }else{
        if(pressed.has(" ")&&!jumpHeld&&grounded)dy=6.8
        jumpHeld=pressed.has(" ")
        dy=Math.max(-18,dy-18*dt)
        const movedY=moveAxis(world,player,1,dy*dt)
        grounded=!movedY&&dy<=0
        if(!movedY)dy=0
      }
      pointCamera()
      if(now-lastStatus>100){
        const hit=currentHit()
        marker.visible=!!hit
        if(hit)marker.position.set(hit.cell[0]+.5,hit.cell[1]+.5,hit.cell[2]+.5)
        ghost.visible=!!hit?.previous
        if(hit?.previous)ghost.position.set(hit.previous[0]+.5,hit.previous[1]+.5,hit.previous[2]+.5)
        setLocation(player.map(Math.floor).join(" · "))
        setLook(hit?materials[hit.material-1]!.name:"Aim at a block")
        lastStatus=now
      }
      if(now-lastSave>3500){saveNow();lastSave=now}
      renderer.render(scene,camera)
      frame=requestAnimationFrame(animate)
    }
    pointCamera();frame=requestAnimationFrame(animate)
    return ()=>{
      cancelAnimationFrame(frame);saveNow()
      if(document.pointerLockElement===canvas)document.exitPointerLock()
      observer.disconnect()
      window.removeEventListener("keydown",keydown)
      window.removeEventListener("keyup",keyup)
      window.removeEventListener("blur",blur)
      document.removeEventListener("pointerlockchange",onLock)
      document.removeEventListener("visibilitychange",blur)
      canvas.removeEventListener("blur",blur)
      canvas.removeEventListener("pointerdown",down)
      canvas.removeEventListener("pointermove",mouse)
      canvas.removeEventListener("pointerup",up)
      canvas.removeEventListener("pointercancel",up)
      canvas.removeEventListener("contextmenu",menu)
      api.current=null
      for(const mesh of meshes)mesh.dispose()
      box.dispose();palette.forEach(m=>m.dispose())
      markerGeometry.dispose();markerMaterial.dispose();ghostGeometry.dispose();ghostMaterial.dispose()
      renderer.dispose();renderer.forceContextLoss();canvas.remove()
    }
  },[world])
  return <section className="wilds-play">
    <header className="wilds-play-head"><button className="soft" onClick={exit}><ArrowLeft size={16}/>Worlds</button>
      <div className="grow"><h2>{world.name}</h2><small>{flight?"Flying":"Walking"} · {location}</small></div>
      <span className="wilds-save">{saved}</span><button className="soft" onClick={manualSave}><Save size={16}/>Save</button></header>
    <div className="wilds-stage">
      <div className="wilds-canvas" ref={mount}/>
      {!problem&&<><div className="wilds-crosshair" aria-hidden="true"/><div className="wilds-target">{look}</div>
        {!focused&&<button className="wilds-start" onClick={()=>api.current?.focus()}><Gamepad2 size={19}/>Enter world</button>}
        <div className="wilds-corner">Morn Wilds <span>Creative sandbox</span></div></>}
      {problem&&<div className="wilds-problem">{problem}</div>}
    </div>
    <div className="wilds-toolbar" aria-label="Building materials">
      {materials.map((m,i)=><button key={m.name} className={picked===i+1?"wilds-material selected":"wilds-material"} aria-pressed={picked===i+1} title={m.name+" ("+(i+1)+")"}
        onClick={()=>{choose(i+1);api.current?.focus()}}><span style={{background:"#"+m.color.toString(16).padStart(6,"0")}}/><kbd>{i+1}</kbd><small>{m.name}</small></button>)}
    </div>
    <div className="wilds-actions"><span><b>WASD</b> move · <b>Mouse / arrows</b> look · <b>Space</b> jump · <b>F</b> fly · <b>E / Q</b> remove / place</span>
      <button className="soft" onClick={()=>api.current?.remove()}>Remove</button><button className="soft" onClick={()=>api.current?.place()}>Place</button>
      <button className="soft" aria-pressed={flight} onClick={()=>api.current?.fly()}>Fly</button><button className="soft" onClick={()=>api.current?.reset()}><Flag size={14}/>Respawn</button></div>
  </section>
}

function initialLibrary(){
  try{return {worlds:typeof window==="undefined"?[]:loadWorlds(window.localStorage),error:""}}
  catch{return {worlds:[] as World[],error:"Your local Wilds library could not be read. It has been left untouched."}}
}
export function GuestWilds(){
  const [initial]=useState(initialLibrary)
  const [worlds,setWorlds]=useState(initial.worlds)
  const list=useRef(worlds);list.current=worlds
  const [active,setActive]=useState<World|null>(null)
  const [name,setName]=useState("")
  const [seed,setSeed]=useState("")
  const [creating,setCreating]=useState(false)
  const [error,setError]=useState(initial.error)
  const file=useRef<HTMLInputElement>(null)
  const persist=useCallback(()=>{
    if(initial.error)return false
    try{saveWorlds(window.localStorage,list.current);return true}
    catch{setError("Could not save locally. Export the world to keep your progress.");return false}
  },[initial.error])
  function update(next:World[]){
    if(initial.error)return false
    try{saveWorlds(window.localStorage,next);list.current=next;setWorlds(next);setError("");return true}
    catch(e){setError(e instanceof Error?e.message:"Could not save worlds.");return false}
  }
  function add(){
    if(worlds.length>=MAX_WORLDS){setError("World library is full. Export and remove a world first.");return}
    const seedValue=seed.trim()?Number(seed):Math.floor(Math.random()*0x100000000)
    if(!Number.isInteger(seedValue)||seedValue<0||seedValue>0xffffffff){setError("Enter a seed between 0 and 4294967295.");return}
    const w=createWorld(name,seedValue)
    if(update([w,...worlds])){setCreating(false);setName("");setSeed("");setActive(w)}
  }
  function exportWorld(w:World){
    const blob=new Blob([JSON.stringify(packWorld(w))],{type:"application/json"})
    const url=URL.createObjectURL(blob),a=document.createElement("a")
    a.href=url;a.download=(w.name.replace(/[^a-zA-Z0-9_-]+/g,"-")||"wilds")+".morn-world.json"
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  async function importWorld(f?:File){
    if(!f)return
    try{
      if(f.size>200000)throw Error("This file is too large for a Wilds world.")
      if(worlds.length>=MAX_WORLDS)throw Error("World library is full.")
      const w=unpackWorld(JSON.parse(await f.text()))
      w.id=crypto.randomUUID();w.name=w.name.slice(0,53)+" (copy)"
      update([w,...list.current])
    }catch(e){setError(e instanceof Error?e.message:"Could not import this world.")}
    finally{if(file.current)file.current.value=""}
  }
  if(active)return <><WildsGame world={active} save={persist} exit={()=>{persist();setActive(null);setWorlds([...list.current])}}/>{error&&<p role="alert" className="wilds-error">{error} <button className="soft" onClick={()=>exportWorld(active)}>Export world</button></p>}</>
  return <section className="wilds">
    <div className="wilds-hero">
      <div className="wilds-art" aria-hidden="true"><div/><div/><div/><div/><div/><div/></div>
      <div className="wilds-intro"><span className="wilds-eyebrow"><Gamepad2 size={17}/>Guest Mode</span>
        <h1>Morn Wilds</h1><p>Explore a colourful mineral world, carve the terrain and build anything. No account, no connection and no playtime limit.</p>
        <div className="row wrap"><button className="primary" disabled={!!initial.error} onClick={()=>setCreating(true)}><Plus size={17}/>Create world</button>
        <button className="soft" disabled={!!initial.error} onClick={()=>file.current?.click()}><Upload size={17}/>Import world</button></div>
        <small>An original Morn sandbox, separate from Minecraft Java Edition.</small>
      </div>
    </div>
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>void importWorld(e.target.files?.[0])}/>
    {error&&<p role="alert" className="wilds-error">{error}</p>}
    {creating&&<form className="wilds-create" onSubmit={e=>{e.preventDefault();add()}}>
      <div className="row"><h2 className="grow">New world</h2><button type="button" className="tool" aria-label="Cancel" onClick={()=>setCreating(false)}><X/></button></div>
      <label>World name<input autoFocus value={name} maxLength={60} placeholder="My wilds" onChange={e=>setName(e.target.value)}/></label>
      <label>Seed (optional)<input value={seed} inputMode="numeric" placeholder="Random terrain" onChange={e=>setSeed(e.target.value)}/></label>
      <button className="primary" type="submit">Create and explore</button>
    </form>}
    <div className="wilds-library-heading"><h2>Local worlds</h2><span>{worlds.length} / {MAX_WORLDS}</span></div>
    {worlds.length===0?<div className="wilds-empty"><Mountain size={36}/><h3>No worlds yet</h3><p>Create your first world to start building.</p></div>:
      <div className="wilds-library">{[...worlds].sort((a,b)=>b.updated-a.updated).map(w=><article key={w.id} className="wilds-card">
        <div className="wilds-world-icon" style={{"--world-hue":w.seed%360} as React.CSSProperties}><Mountain size={27}/></div>
        <div className="grow min-w-0"><h3>{w.name}</h3><small>Seed {w.seed} · {new Date(w.updated).toLocaleDateString()}</small></div>
        <button className="primary" onClick={()=>setActive(w)}>Play</button>
        <button className="tool" title="Export world" aria-label={"Export "+w.name} onClick={()=>exportWorld(w)}><Download size={17}/></button>
        <button className="tool" title="Delete world" aria-label={"Delete "+w.name} onClick={()=>{if(window.confirm("Delete "+w.name+" from this device? This cannot be undone."))update(worlds.filter(v=>v!==w))}}><Trash2 size={17}/></button>
      </article>)}</div>}
    <p className="wilds-local-note">Worlds stay on this device. Export them before reinstalling Windows or clearing Morn's app data.</p>
  </section>
}
