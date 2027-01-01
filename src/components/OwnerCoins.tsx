import { useEffect, useRef, useState } from "react"
import { Coins, LoaderCircle, ArrowUpRight, Check } from "lucide-react"
import { ownerGift, type Gift, type Delivery } from "../lib/engine"
import type { Player } from "../lib/auth"
import { ownsBanner } from "../lib/locker"

export function canGiveCoins(player: Player) {
  return player.active && player.signedIn && !player.needsLogin && !player.removing &&
    !player.refreshing && ownsBanner(player.profile.id)
}

const descriptions: Record<Delivery, string> = {
  queued: "Request submitted. Morn is checking the live coin list.",
  uncertain: "Couldn't confirm delivery. Check this receipt before creating another gift.",
  browser: "In GitHub, choose Commit changes and confirm the commit to main. Then check delivery here.",
  published: "Published. The player receives the coins when Morn next checks for gifts.",
  waiting: "This receipt isn't on the live list yet. Updates can take a few minutes.",
}

export function giftInput(name: string, amount: string) {
  name = name.trim()
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name) || !/^[1-9][0-9]{0,9}$/.test(amount) || Number(amount) > 2147483647)
    return null
  return { name, coins: Number(amount) }
}

// Keep an in-flight receipt when Accounts closes so a retry uses the same ID.
// Do not persist player details to disk or expose this to a different account.
const pending = new Map<string, {gift: Gift; status: Delivery}>()

export function OwnerCoins({player, disabled}: {player: Player; disabled: boolean}) {
  if (!canGiveCoins(player)) return null
  return <GiftForm key={player.profile.id} id={player.profile.id} disabled={disabled}/>
}

function GiftForm({id, disabled}: {id: string; disabled: boolean}) {
  const saved = pending.get(id)
  const [open, toggle] = useState(!!saved)
  const [name, setName] = useState(saved?.gift.name ?? "")
  const [amount, setAmount] = useState(saved?.gift.coins.toString() ?? "")
  const [gift, setGift] = useState<Gift | undefined>(saved?.gift)
  const [delivery, setDelivery] = useState<Delivery | undefined>(saved?.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const working = useRef(false)
  const input = giftInput(name,amount)
  const locked = busy || disabled
  const published = delivery === "published"

  async function perform(step: "review" | "send" | "browser" | "status") {
    if (locked || working.current || !input || (step !== "review" && !gift)) return
    working.current = true
    setBusy(true)
    setError("")
    try {
      if (step === "review") {
        const result = await ownerGift(id, { ...input, step })
        if (!("receipt" in result)) throw new Error("Could not review this gift.")
        setGift(result)
      } else if (gift) {
        if (step !== "status") pending.set(id,{gift,status:"uncertain"})
        const result = await ownerGift(id, { ...gift, step })
        if (!("status" in result)) throw new Error("Couldn't confirm delivery.")
        const { status } = result
        const current = pending.get(id)
        if (current?.gift.receipt !== gift.receipt) return
        const next = status === "waiting" && current.status === "browser" ? "browser" : status
        pending.set(id, { gift, status: next })
        setDelivery(next)
      }
    } catch (e) {
      setError(String(e))
      if (step === "send" || step === "browser") setDelivery("uncertain")
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!open || !gift || !delivery || published || disabled || busy || error) return
    const timer = window.setTimeout(() => void perform("status"), 30_000)
    return () => window.clearTimeout(timer)
  }, [open, gift, delivery, published, disabled, busy, error])

  function reset() {
    if (delivery && !published && !window.confirm("This gift may still arrive. Start a different gift?")) return
    pending.delete(id)
    if (delivery) { setName(""); setAmount("") }
    setGift(undefined); setDelivery(undefined); setError("")
  }

  return <div className="owner-coins">
    <button type="button" className="account-secondary" onClick={() => toggle(!open)}
      disabled={locked} aria-expanded={open}><Coins size={15}/> Give coins</button>
    {open && <form onSubmit={e=>{ e.preventDefault(); if (!delivery) void perform(gift ? "send" : "review") }}>
      {!gift ? <>
        <label htmlFor="gift-user">Minecraft Java username</label>
        <input id="gift-user" autoComplete="off" spellCheck={false} maxLength={16}
          value={name} disabled={locked} onChange={e=>setName(e.target.value)} placeholder="Player name"/>
        <label htmlFor="gift-coins">Coins</label>
        <input id="gift-coins" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="50"
          value={amount} disabled={locked} onChange={e=>setAmount(e.target.value)}/>
        {(name || amount) && !input && <small>Use a Java username and a whole number from 1 to 2,147,483,647.</small>}
        <button className="account-primary" disabled={locked || !input}>Review gift</button>
      </> : <>
        <div className="gift-summary">
          <strong>{gift.coins.toLocaleString()} coins → {gift.name}</strong>
          <small>{delivery ? "Receipt " + gift.receipt : gift.uuid}</small>
        </div>
        {!delivery ? <>
          <p>GitHub publishes the amount and a hash of the player’s UUID. If Morn needs approval, it will open GitHub in your browser.</p>
          <button className="account-primary" disabled={locked}><Coins size={15}/>Send coins</button>
        </> : <>
          <p role="status">{published && <Check size={15}/>} {descriptions[delivery]}</p>
          {!published && <>
            <button type="button" className="account-primary" disabled={locked} onClick={()=>void perform("status")}>Check delivery</button>
            <button type="button" className="account-secondary" disabled={locked} onClick={()=>void perform("browser")}>
              <ArrowUpRight size={14}/>Open same receipt on GitHub
            </button>
          </>}
        </>}
        <button type="button" className="account-secondary" disabled={locked} onClick={reset}>{delivery ? "New gift" : "Edit"}</button>
      </>}
      {busy && <p role="status"><LoaderCircle size={14} className="auth-spin"/> Working…</p>}
      {error && <div className="account-error" role="alert">{error}</div>}
    </form>}
  </div>
}
