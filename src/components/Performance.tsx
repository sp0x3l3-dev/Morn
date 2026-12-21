import { useState } from "react"
import { ArrowRight, Gauge, Undo2 } from "lucide-react"
import { run, useDashboard, useRead, type GraphicsPlan } from "../lib/engine"
import { supportsPerformance, type Instance } from "../lib/home"
import { useUi } from "../lib/store"
import { Dialog, Status } from "./Shared"

type Setting = GraphicsPlan["changes"][number]["key"]
const labels: Record<Setting, string> = {
  particles: "Particles", entityShadows: "Entity shadows", renderDistance: "Render distance", renderClouds: "Clouds",
}
function display(key: Setting, value: string) {
  if (key === "renderDistance") return value + " chunks"
  if (key === "particles") return value === "0" ? "All" : "Decreased"
  const v = value.replaceAll('"', "")
  if (key === "renderClouds" && v === "true") return "Fancy"
  return v === "fast" ? "Fast" : v === "true" ? "On" : "Off"
}

export function Performance({ instance, close }: { instance: Instance; close: () => void }) {
  const { id, name, loader, profile } = instance
  const query = useRead("graphics", id, {})
  const { data: dashboard } = useDashboard()
  const [busy, setBusy] = useState(false)
  const plan = query.data
  const notify = useUi(s => s.notify)
  const mods = supportsPerformance(loader)
  const blocked = busy || Boolean(dashboard?.job)
  async function apply(mode?: string) {
    if (blocked || (!mode && !plan)) return
    setBusy(true)
    try {
      if (mode) {
        const count = await run("performance", id, { mode })
        if (count !== undefined) {
          close()
          notify(mode + " applied to " + name + ".")
        }
      } else if (plan) {
        const count = await run("tuneGraphics", id, plan)
        if (count !== undefined) {
          close()
          notify(count === 0 ? "Kept your current settings." :
            plan.restore ? "Restored video settings for " + name + "." : "FPS boost applied to " + name + ".")
        } else {
          void query.refetch()
        }
      }
    } finally { setBusy(false) }
  }
  return (
    <Dialog title={"Performance · " + name} close={close}>
      {dashboard?.job && !busy && <p role="status">Finish the current task or close Minecraft before making changes.</p>}
      <div className="box stack">
        <h3 className="row"><Gauge size={18} />{plan?.restore ? "Restore video settings" : "FPS boost"}</h3>
        <Status query={query} />
        {plan && !query.error && <>
          {plan.changes.length ? <p>{plan.restore
            ? "Restore only settings that still match the boost. Your later changes stay in place."
            : "Reduce graphics load for this instance. You can undo these changes here."}</p>
            : <p>{plan.restore
              ? "You changed the boosted settings in Minecraft. Your current values will stay in place."
              : "No supported video settings need lowering."}</p>}
          {plan.changes.map(({ key, from, to }) => (
            <div className="row wrap" key={key}>
              <span className="grow">{labels[key]}</span>
              <small>{display(key, from)}</small>
              <ArrowRight aria-label="to" size={14}/>
              <b>{display(key, to)}</b>
            </div>
          ))}
          {(plan.restore || plan.changes.length > 0) &&
            <button className="primary" disabled={blocked || query.isFetching} onClick={() => void apply()}>
              {plan.restore && <Undo2/>}
              {plan.restore ? plan.changes.length ? "Restore settings" : "Clear restore point" : "Apply FPS boost"}
            </button>}
        </>}
      </div>
      <div className="stack">
        <h3>Optimization mods · {profile || "Default"}</h3>
        <p id="profile-description">{mods
          ? "Install compatible mods from Modrinth and apply launch settings. Max FPS includes Sodium, Lithium, FerriteCore and Entity Culling."
          : loader + " does not support these mod profiles. Choose Fabric, Quilt or NeoForge."}</p>
        <div className="row wrap">
          {["Max FPS", "Balanced", "Low-end PC"].map(mode => (
            <button className="soft" key={mode} aria-pressed={mode === profile} disabled={!mods || blocked}
              aria-describedby="profile-description" onClick={() => void apply(mode)}>{mode}</button>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
