import { Check, Moon, Sun, Sunset } from "lucide-react"
import { useState } from "react"
import { Scenery } from "./Scenery"
import { useUi } from "../lib/store"

export function Display() {
  const { appearance, setLook } = useUi()
  const [badges, setBadges] = useState(() => typeof document === "undefined" || document.documentElement.dataset.hideBadge !== "true")
  function toggleBadge(){
    document.documentElement.dataset.hideBadge=String(badges)
    try{localStorage.setItem("morn.hideLauncherBadge",String(badges))}
    catch{useUi.getState().notify("This badge preference will reset on restart.")}
    setBadges(!badges)
  }
  return <section className="box stack display-preferences">
    <h2>Display</h2>
    <p>Changes apply immediately and are saved on this device.</p>
    <div className="pair" role="group" aria-label="Display mode">
      {(["dark", "light"] as const).map((mode) => {
        const selected = appearance.mode === mode
        const Icon = mode === "dark" ? Moon : Sun
        return <button key={mode} className="mode-option" aria-pressed={selected}
          onClick={() => setLook({ ...appearance, mode })}>
          <span aria-hidden="true" className={"mode-preview " + mode}>
            <i /><i /><i><Scenery/></i><i /><i />
          </span>
          <span className="row"><Icon size={17} />{mode === "dark" ? "Dark" : "Light"}
            {selected && <Check className="ml-auto" size={18} />}</span>
        </button>
      })}
    </div>
    <div className="comfort row">
      <Sunset size={23} />
      <div className="grow">
        <h3>Eye comfort</h3>
        <p>Dim Morn and add a warm yellow tint. Only the launcher changes.</p>
      </div>
      <button className="switch" role="switch" aria-label="Eye comfort" aria-checked={appearance.warm}
        onClick={() => setLook({ ...appearance, warm: !appearance.warm })}><i /></button>
    </div>
    <div className="comfort row">
      <div className="grow">
        <h3>Launcher name badge</h3>
        <p>Show the pink M next to your name. For in-game badges and the inventory button, press Right Shift in a world and choose Settings.</p>
      </div>
      <button className="switch" role="switch" aria-label="Launcher name badge" aria-checked={badges} onClick={toggleBadge}><i /></button>
    </div>
  </section>
}
