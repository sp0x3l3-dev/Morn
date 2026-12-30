import { CalendarCheck, Check, LockKeyhole, Sparkles } from "lucide-react"
import type { CreatorBalance } from "../lib/engine"
import cape from "../art/vidavafk.png?inline"
import moon from "../art/vidavafk-moon.png?inline"

type Props = {
  signedIn: boolean
  rewards: CreatorBalance | undefined
  equipped: boolean
  disabled: boolean
  signIn: () => void
  unlock: () => void
  toggle: () => void
}

export function CreatorCapes({ signedIn, rewards, equipped, disabled, signIn, unlock, toggle }: Props) {
  const balance = signedIn ? rewards : undefined
  const left = balance ? Math.max(0, balance.cost - balance.points) : 0
  const visits = balance ? Math.ceil(left / balance.daily) : 0
  return <section className="creator-capes box stack" aria-label="Creator capes">
    <div className="row wrap">
      <h3 className="grow">Creator capes</h3>
      {balance && <strong className="creator-points" aria-live="polite">
        <Sparkles size={15}/>{balance.points} points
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
        {balance && <b>{balance.owned ? (equipped ? "Equipped" : "Owned") : balance.cost + " points"}</b>}
      </div>
    </div>
    <small>The crescent glows at night in the Overworld. Wear an Elytra to see the design on both wings.</small>
    {!signedIn && <>
      <p>Earn free points each day you open Morn with your Minecraft profile signed in.</p>
      <button className="primary" onClick={signIn}>Sign in to earn points</button>
    </>}
    {balance && <>
      <div className="creator-daily">
        <CalendarCheck size={19}/>
        <div><b>Daily login · +{balance.daily} points</b>
          <small>Open Morn while signed in. Resets at 00:00 UTC. Missed days don’t reset your progress.</small>
        </div>
      </div>
      {!balance.owned ? <>
        <div className="section-line">
          <b>{visits ? visits + (visits === 1 ? " more day" : " more days") : "Ready to unlock"}</b>
          <small>{balance.points} / {balance.cost} points</small>
        </div>
        <progress aria-label="Cape unlock progress" value={Math.min(balance.cost,balance.points)} max={balance.cost}/>
        <button className="primary" disabled={disabled || left > 0} onClick={unlock}>
          {left > 0 ? <><LockKeyhole size={15}/>{left} more points needed</> : "Unlock for " + balance.cost + " points"}
        </button>
      </> : <button className={equipped ? "soft" : "primary"} disabled={disabled} onClick={toggle}>
        {equipped ? "Unequip cape" : <><Check size={16}/>Equip cape</>}
      </button>}
      <small>Points and unlocks stay on this device for this profile. Enable Morn Companion under In game to wear the cape on your next launch. Only you can see it.</small>
    </>}
  </section>
}
