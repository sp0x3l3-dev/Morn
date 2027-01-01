import { Keyboard, Palette, SlidersHorizontal } from "lucide-react"
import { useState } from "react"
import { run, useDashboard, useRead } from "../lib/engine"
import { useUi } from "../lib/store"

type GameProps = { instance: string|undefined; name: string|undefined; enabled:boolean; automatic:boolean; eligible:boolean }

export function GameAppearance({instance,name,enabled,automatic,eligible}:GameProps) {
  const { data,refetch } = useDashboard()
  const notify = useUi(s=>s.notify)
  const [busy,setBusy]=useState(false)
  const status=useRead("companionStatus",instance??"",{},!!instance&&automatic)
  const label=automatic ? status.error ? "Setup needed" : status.isPending ? "Checking…" : "Automatic"
    : enabled ? eligible ? "Enabled" : "Inactive" : "Off"
  async function toggle(disable:boolean){
    if(!instance || busy || data?.job || (!enabled && !eligible))return
    const message=disable
      ? "Disable Morn Companion for "+name+" on the next launch? Saved outfits and other mods will stay."
      : "Enable Morn Companion for "+name+"? Morn installs Fabric API from Modrinth if needed. Mods run code on your device. Up to 64 saved skins are shared with this game and its mods at launch. On compatible servers, players can see your badge and equipped public items. Change sharing in Right Ctrl → Profile. Applying a skin sends it to Minecraft after you confirm."
    if(!window.confirm(message))return
    setBusy(true)
    try{
      const result=await run("setCompanion",instance,{disable})
      if(result===undefined)return
      await refetch()
      notify(disable?"Companion disabled for the next launch.":"Relaunch Minecraft and press Right Shift to open your locker.")
    }finally{setBusy(false)}
  }
  return <section className="box stack game-appearance">
    <div className="section-line"><h3>Morn Companion</h3><small>{label}</small></div>
    {automatic&&<small>Companion turns on when you sign in and loads on the next compatible online launch.
      Disable it here to keep it off for this instance. Automatic mode leaves your saved skin library private.</small>}
    {automatic&&status.error&&<small role="status">Minecraft will launch without Companion. {String(status.error)}</small>}
    <div className="row"><Palette size={18}/><div><b>World colours</b>
      <small>Choose Vanilla, Fresh or Vivid for grass, leaves, water and daylight skies.</small></div></div>
    <div className="row"><Keyboard size={18}/><div><b>Right Ctrl → Morn Settings</b>
      <small>Press Right Shift for the locker. Remap either shortcut in Minecraft’s key binds.</small></div></div>
    <div className="row"><SlidersHorizontal size={18}/><div><b>Multiplayer cosmetics</b>
      <small>Share equipped items in Morn LAN worlds or on servers running Morn Presence.
        Change sharing under Right Ctrl → Profile. Imports and try-ons stay private.</small></div></div>
    {!eligible&&<small>Choose Fabric 1.21.11 (Loader 0.18.4+), 26.1–26.1.2 or 26.2 (0.20.1+), or 26.3 (0.19.5+).</small>}
    <button className={enabled?"soft":"primary"} disabled={busy||!!data?.job||(!eligible&&!enabled)||!instance} onClick={()=>void toggle(enabled)}>
      <SlidersHorizontal size={15}/>{busy?"Saving…":enabled?"Disable companion":"Enable companion"}
    </button>
    {automatic&&<button className="soft" disabled={busy||!!data?.job||status.isPending}
      onClick={()=>void toggle(false)}>{status.error?"Set up companion":"Include saved skins and cloaks"}</button>}
  </section>
}
