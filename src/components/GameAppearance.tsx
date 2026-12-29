import { Keyboard, Palette, PanelBottom, SlidersHorizontal } from "lucide-react"
import { useState } from "react"
import { run, useDashboard } from "../lib/engine"
import { useUi } from "../lib/store"

type GameProps = { instance: string|undefined; name: string|undefined; enabled:boolean; eligible:boolean }

export function GameAppearance({instance,name,enabled,eligible}:GameProps) {
  const { data,refetch } = useDashboard()
  const notify = useUi(s=>s.notify)
  const [busy,setBusy]=useState(false)
  async function toggle(){
    if(!instance || busy || data?.job || (!enabled && !eligible))return
    const message=enabled
      ? "Disable Morn Companion for "+name+" on the next launch? Saved outfits and other mods will stay."
      : "Enable Morn Companion for "+name+"? Morn installs Fabric API from Modrinth if needed. Mods run code on your device. Up to 64 saved skins are shared with this game and its mods at launch. Applying a skin sends it to Minecraft after you confirm."
    if(!window.confirm(message))return
    setBusy(true)
    try{
      const result=await run("setCompanion",instance,{disable:enabled})
      if(result===undefined)return
      await refetch()
      notify(enabled?"Companion disabled for the next launch.":"Relaunch Minecraft and press Right Shift to open your locker.")
    }finally{setBusy(false)}
  }
  return <section className="box stack game-appearance">
    <div className="section-line"><h3>Morn Companion</h3><small>{enabled?eligible?"Enabled":"Inactive":"Optional"}</small></div>
    <div className="game-sample" aria-hidden="true">
      <div className="game-bar">{Array.from({length:9},(_,i)=><span key={i}/>)}</div>
    </div>
    <div className="row"><Palette size={18}/><div><b>World colours</b>
      <small>Choose Vanilla, Fresh or Vivid for grass, leaves, water and daylight skies.</small></div></div>
    <div className="row"><PanelBottom size={18}/><div><b>Menus and hotbar</b>
      <small>Soft corners, four accent colours and a sliding slot marker. Switch to instant motion at any time.</small></div></div>
    <div className="row"><Keyboard size={18}/><div><b>Right Ctrl → Morn Settings</b>
      <small>Press Right Shift for the locker. Remap either shortcut in Minecraft’s key binds.</small></div></div>
    {!eligible&&<small>Choose Fabric 1.21.11 (Loader 0.18.4+), 26.1–26.1.2 or 26.2 (0.20.1+), or 26.3 (0.19.5+).</small>}
    <button className={enabled?"soft":"primary"} disabled={busy||!!data?.job||(!eligible&&!enabled)||!instance} onClick={()=>void toggle()}>
      <SlidersHorizontal size={15}/>{busy?"Saving…":enabled?"Disable companion":"Enable companion"}
    </button>
  </section>
}
