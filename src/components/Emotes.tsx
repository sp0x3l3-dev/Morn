import { useState } from "react"
import { Check, Download, Gamepad2, Keyboard, Square } from "lucide-react"
import catalog from "../../src-tauri/emotes.json"
import { run, useDashboard } from "../lib/engine"
import { useUi } from "../lib/store"

function Figure({ index }: { index: number }) {
  const pose = catalog[index]!.poses
  const frame = pose[[1,1,2,2,2,5,1,4][index]!]!
  const arm = (side: number, pitch: number, roll: number) => {
    const angle = side * (Math.abs(roll) + Math.abs(pitch) * .73) * Math.PI / 180
    const x = 16 + side * 4, y = 13
    return <path d={["M",x,y,"l", Math.sin(angle)*8, Math.cos(angle)*8].join(" ")}/>
  }
  return <svg viewBox="0 0 32 34" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="3.8"
    strokeLinecap="round" strokeLinejoin="round">
    <circle cx="16" cy="6" r="3.7" stroke="none" fill="currentColor"/>
    <path d="M12 13h8 M16 13v8" strokeWidth="5.5"/>
    {arm(-1,frame[1]!,frame[2]!)}{arm(1,frame[3]!,frame[4]!)}
    <path d={"M16 20L" + (11+frame[7]!*.12) + " 30M16 20L" + (21-frame[8]!*.12) + " 30"}/>
  </svg>
}

export function Emotes({ active, select }: { active: number; select: (index: number) => void }) {
  const { data: dashboard, refetch } = useDashboard()
  const targets = dashboard?.instances.filter(i => i.loader !== "Vanilla") ?? []
  const { selected, open, notify } = useUi()
  const [id, target] = useState(selected.id)
  const [pending, wait] = useState(false)
  const [done, saved] = useState("")
  const item = targets.find(i => i.id === id) ?? targets[0]
  const current = catalog[active]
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
    <div className="section-line"><h3>Emote wheel</h3><small>8 free emotes</small></div>
    <div className="wheel" role="group" aria-label="Preview an emote">
      {catalog.map((dance,index) => {
        const angle = index * Math.PI / 4
        return <button key={dance.slug} aria-pressed={index === active} aria-label={dance.name}
          title={dance.name} onClick={() => select(index === active ? -1 : index)}
          style={{left: (50 + 36 * Math.sin(angle)) + "%", top: (50 - 36 * Math.cos(angle)) + "%"}}>
          <Figure index={index}/>
        </button>
      })}
      <div aria-live="polite" className="wheel-center">
        <b>{current?.name ?? "Choose"}</b>
        {current ? <button aria-label="Stop emote" onClick={() => select(-1)}><Square size={10} fill="currentColor"/>Stop</button> : <small>an emote</small>}
      </div>
    </div>
    <div className="row"><Gamepad2 size={17}/><b>Play in Minecraft</b></div>
    {item ? <>
      <select aria-label="Emote instance" value={item.id} onChange={e => target(e.target.value)} disabled={pending}>
        {targets.map(i => <option key={i.id} value={i.id}>{i.name} · {i.loader} {i.version}</option>)}
      </select>
      <button className="primary" onClick={() => void install("pack")} disabled={blocked}>
        {done === item.id ? <Check/> : <Download/>}
        {pending ? "Adding emotes…" : done === item.id ? "Emotes added" : "Add emotes & Emotecraft"}
      </button>
      {(eligible || enabled) && <div className="box stack">
        <div className="section-line"><b>Morn Companion</b><small>{enabled ? eligible ? "Enabled" : "Inactive" : "Optional"}</small></div>
        <small>Fabric 26.3 · Click Morn Client in the bottom right of your inventory. Open Locker to try on pets, wings and more, or paint a local cape. Move while dancing. Sneak or attack to stop.</small>
        <small>Shares recent saved skins with this instance at launch. A skin change needs confirmation. Other players may need to rejoin.</small>
        <button className="soft" disabled={blocked} onClick={() => void install(enabled ? "disable" : "companion")}>
          {enabled ? "Disable companion" : "Install emotes + companion"}
        </button>
      </div>}
      {!eligible && !enabled && <small>For inventory skins, coins and movement during emotes, choose a Fabric 26.3 instance.</small>}
      {dashboard?.job && <small>Finish the current task before installing.</small>}
    </> : <button className="soft" onClick={() => open("create")}>Create a modded instance</button>}
    <small className="key-help"><Keyboard size={15}/>Press <kbd>B</kbd> in game to open the wheel.</small>
    <small>Assign your favourites in Emotecraft. Change the key in Minecraft under Options → Controls → Key Binds → Open Emote Wheel.</small>
    <small>Other players need compatible emote support to see you move.</small>
  </section>
}
