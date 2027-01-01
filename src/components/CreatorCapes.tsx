import { CalendarCheck, Check, LockKeyhole, Sparkles } from "lucide-react"
import type { CreatorBalance } from "../lib/engine"
import cape from "../art/vidavafk.png?inline"
import cat from "../art/vidav-cat.png?inline"
import moon from "../art/vidavafk-moon.png?inline"

type Props = {
  signedIn: boolean
  rewards: CreatorBalance | undefined
  equipped: boolean
  catEquipped: boolean
  toggleCat: () => void
  preview: (back: boolean) => void
  disabled: boolean
  signIn: () => void
  unlock: () => void
  toggle: () => void
}

export function CreatorCapes({ signedIn, rewards, equipped, catEquipped, toggleCat, preview, disabled, signIn, unlock, toggle }: Props) {
  const balance = signedIn ? rewards : undefined
  const left = balance ? Math.max(0, balance.cost - balance.points) : 0
  const visits = balance ? Math.ceil(left / balance.daily) : 0
  return <section className="creator-capes box stack" aria-label="Creator capes">
    <div className="row wrap">
      <h3 className="grow">Creator capes</h3>
      {balance && <strong className="creator-points" aria-live="polite">
        <Sparkles size={15}/>{balance.points} coins
      </strong>}
    </div>
    <div className="creator-feature">
      <div className="creator-print">
        <span>
          <img src={cape} width={80} height={128} alt="Navy cape with a glowing cyan crescent and a teal hem"/>
          <img className="creator-moon" src={moon} width={80} height={128} alt=""/>
        </span>
      </div>
      <div>
        <small>Creator collaboration</small>
        <h2>VidavAFK <span>×</span> Morn</h2>
        {balance && <b>{balance.owned ? "Owned" : balance.cost + " coins"}</b>}
      </div>
    </div>
    <div className="creator-pair">
      <button className="soft" onClick={() => preview(true)}>
        <img src={cape} alt="" width="25" height="40"/>Preview cape
      </button>
      <button className="soft" onClick={() => preview(false)}>
        <img src={cat} alt="" width="56" height="56"/>Preview cat
      </button>
    </div>
    <p>One unlock includes the cape and the cat. The black cat naps on your head and leaps up to catch a firefly.</p>
    <small>The crescent glows at night in the Overworld. Wear an Elytra to see the design on both wings.</small>
    {!signedIn && <>
      <p>Sign in with your Minecraft profile to earn coins each day you open Morn.</p>
      <button className="primary" onClick={signIn}>Sign in to earn coins</button>
    </>}
    {balance && <>
      <div className="creator-daily">
        <CalendarCheck size={19}/>
        <div><b>Daily login · +{balance.daily} coins</b>
          <small>Open Morn while signed in. Resets at 00:00 UTC. Missed days don’t reset your progress.</small>
        </div>
      </div>
      {!balance.owned ? <>
        <div className="section-line">
          <b>{visits ? visits + (visits === 1 ? " more day" : " more days") : "Ready to unlock"}</b>
          <small>{balance.points} / {balance.cost} coins</small>
        </div>
        <progress aria-label="Bundle unlock progress" value={Math.min(balance.cost,balance.points)} max={balance.cost}/>
        <button className="primary" disabled={disabled || left > 0} onClick={unlock}>
          {left > 0 ? <><LockKeyhole size={15}/>{left} more coins needed</> : "Unlock for " + balance.cost + " coins"}
        </button>
      </> : <div className="creator-pair">
        <button className={equipped ? "soft" : "primary"} disabled={disabled} onClick={toggle}>
          {equipped ? "Unequip cape" : <><Check size={16}/>Equip cape</>}
        </button>
        <button className={catEquipped ? "soft" : "primary"} disabled={disabled} onClick={toggleCat}>
          {catEquipped ? "Unequip cat" : <><Check size={16}/>Equip cat</>}
        </button>
      </div>}
      <small>Coins and unlocks stay on this device for this profile. Companion loads automatically on compatible Fabric launches. Check In game for setup. Players using Morn can see them in shared Morn LAN worlds and on servers with Morn Presence.</small>
    </>}
  </section>
}
