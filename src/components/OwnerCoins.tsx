import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Check, Coins, Gift as Present, LoaderCircle, MinusCircle, Undo2 } from "lucide-react"
import { ownerGift, type CoinMode, type Delivery, type Gift, type GiftHistory } from "../lib/engine"
import type { Player } from "../lib/auth"
import { GiftDesigner } from "./GiftDesigner"
import { GiftCard } from "./GiftCard"
import { newYear, validCard } from "../lib/giftCards"
import { ownsBanner } from "../lib/locker"

export function canGiveCoins(player: Player) {
  return player.active && player.signedIn && !player.needsLogin && !player.removing &&
    !player.refreshing && ownsBanner(player.profile.id)
}

const actions = {
  give: { label: "Give coins", icon: Coins, review: "Review gift", confirm: "Send coins" },
  everyone: { label: "Give everyone", icon: Present, review: "Review gift for everyone", confirm: "Send to everyone" },
  remove: { label: "Remove coins", icon: MinusCircle, review: "Review removal", confirm: "Confirm removal" },
  undo: { label: "Undo gift", icon: Undo2, review: "Review undo", confirm: "Confirm undo" },
}
const descriptions: Record<Delivery, string> = {
  queued: "Submitted. Morn is checking the live coin history.",
  uncertain: "Couldn’t confirm delivery. Check this receipt before trying again.",
  browser: "In GitHub, choose Commit changes and confirm the commit to main. Then check delivery here.",
  published: "Published. The change applies when the player’s launcher next checks for coins.",
  waiting: "This receipt hasn’t appeared yet. It can take a few minutes.",
}

function validName(name: string) {
  return /^[A-Za-z0-9_]{1,16}$/.test(name.trim())
}

export function giftInput(name: string, amount: string) {
  if (!validName(name) || !/^[1-9][0-9]{0,9}$/.test(amount) || Number(amount) > 2147483647)
    return null
  return { name: name.trim(), coins: Number(amount) }
}

// Keep the same receipt across dialog closes, without saving player names to disk.
const pending = new Map<string, { gift: Gift; status: Delivery }>()

export function OwnerCoins({ player, disabled }: { player: Player; disabled: boolean }) {
  if (!canGiveCoins(player)) return null
  return <GiftForm key={player.profile.id} id={player.profile.id} disabled={disabled}/>
}

function GiftForm({ id, disabled }: { id: string; disabled: boolean }) {
  const saved = pending.get(id)
  const [mode, setMode] = useState<CoinMode>(saved?.gift.mode ?? "give")
  const [open, toggle] = useState(!!saved)
  const [name, setName] = useState(saved?.gift.name ?? "")
  const [amount, setAmount] = useState(saved?.gift.coins.toString() ?? "")
  const [design, change] = useState(saved?.gift.card ?? newYear)
  const [acknowledged, acknowledge] = useState(false)
  const everyone = mode === "everyone"
  const [history, setHistory] = useState<GiftHistory>()
  const [original, select] = useState("")
  const [gift, setGift] = useState<Gift | undefined>(saved?.gift)
  const [delivery, setDelivery] = useState<Delivery | undefined>(saved?.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const working = useRef(false)
  const chosen = history?.choices.find(g => g.id === original)
  const input = everyone
    ? validCard(design) && giftInput("Everyone", amount)
    : giftInput(name, mode === "undo" ? String(chosen?.coins ?? "") : amount)
  const locked = busy || disabled
  const published = delivery === "published"
  const action = actions[mode]

  function clearHistory() {
    setHistory(undefined)
    select("")
  }

  function reset(next: CoinMode, editing = false) {
    if (delivery && !published && !window.confirm("This request may still apply. Start another change?")) return
    pending.delete(id)
    if (!editing) {
      clearHistory()
      setAmount(next === "everyone" ? "50" : "")
      if (mode === next || everyone || next === "everyone") setName("")
    }
    acknowledge(false)
    setGift(undefined)
    setDelivery(undefined)
    setError("")
    setMode(next)
    toggle(true)
  }

  async function perform(step: "history" | "review" | "send" | "browser" | "status") {
    if (locked || working.current || (!everyone && !validName(name))) return
    if (step === "send" && everyone && !acknowledged) return
    working.current = true
    setBusy(true)
    setError("")
    try {
      if (step === "history") {
        clearHistory()
        const result = await ownerGift(id, { step, name: name.trim() })
        if (!("choices" in result)) throw new Error("Couldn’t load past gifts.")
        setName(result.name)
        setHistory(result)
      } else if (step === "review" && input) {
        const result = await ownerGift(id, {
          ...input, step, mode, original: chosen?.id ?? null, ...(everyone && { card: design })
        })
        if (!("receipt" in result)) throw new Error("Couldn’t review this change.")
        acknowledge(false)
        setGift(result)
      } else if (gift && step !== "review") {
        if (step !== "status") pending.set(id, { gift, status: "uncertain" })
        const result = await ownerGift(id, step === "status" ? { ...gift, step } : { ...gift, step, confirmed: true, confirmEveryone: everyone })
        if (!("status" in result)) throw new Error("Couldn’t confirm delivery.")
        const current = pending.get(id)
        if (current?.gift.receipt !== gift.receipt) return
        const next = result.status === "waiting" && current.status === "browser" ? "browser" : result.status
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

  return <div className="owner-coins">
    <div className="coin-actions" role="group" aria-label="Owner coin controls">
      {(Object.keys(actions) as CoinMode[]).map(key => {
        const { label, icon: Icon } = actions[key]
        return <button key={key} type="button" className="account-secondary" disabled={locked}
          aria-expanded={open && mode === key} onClick={() => mode === key ? toggle(!open) : reset(key)}>
          <Icon size={15}/>{label}
        </button>
      })}
    </div>
    {open && <form onSubmit={e => {
      e.preventDefault()
      if (!gift) void perform(mode === "undo" && !chosen ? "history" : "review")
    }}>
      {!gift ? <>
        {everyone ? <>
          <GiftDesigner design={design} amount={amount} disabled={locked} change={change} setAmount={setAmount}/>
          {!input && <small>Enter a headline and a whole number from 1 to 2,147,483,647 per player.</small>}
        </> : <>
        <label htmlFor="gift-user">Minecraft Java username</label>
        <input id="gift-user" autoComplete="off" spellCheck={false} maxLength={16} value={name}
          disabled={locked} onChange={e => { setName(e.target.value); clearHistory(); setError("") }} placeholder="Player name"/>
        {mode === "undo" ? <>
          <button type="button" className="account-secondary" disabled={locked || !validName(name)}
            onClick={() => void perform("history")}>{history ? "Refresh gifts" : "Find gifts"}</button>
          {history && (!history.choices.length
            ? <p role="status">No individual gifts available to undo for {history.name}.</p>
            : <>
              <label htmlFor="gift-original">Gift to undo · newest first</label>
              <select id="gift-original" value={original} disabled={locked} onChange={e => select(e.target.value)}>
                <option value="">Choose a gift</option>
                {history.choices.map((g, index) => <option key={g.id} value={g.id}>
                  {index + 1}. {g.coins.toLocaleString()} coins · {g.id.slice(-10)}
                </option>)}
              </select>
              {chosen && <small>Receipt {chosen.id}</small>}
            </>)}
        </> : <>
          <label htmlFor="gift-coins">Coins to {mode}</label>
          <input id="gift-coins" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="50"
            value={amount} disabled={locked} onChange={e => setAmount(e.target.value)}/>
          {(name || amount) && !input && <small>Enter a Java username and a whole number from 1 to 2,147,483,647.</small>}
        </>}
        </>}
        {(mode !== "undo" || chosen) && <button type="submit" className="account-primary" disabled={locked || !input}>{action.review}</button>}
      </> : <>
        {gift.card && <GiftCard name="Alex" gift={{design:gift.card, coins:gift.coins}} preview/>}
        <div className="gift-summary">
          {everyone ? <strong>{gift.coins.toLocaleString()} coins for every Morn player</strong> :
          <strong>{mode === "give" ? "Give" : mode === "remove" ? "Remove" : "Undo gift of"} {gift.coins.toLocaleString()} coins {mode === "give" ? "to" : "from"} {gift.name}</strong>}
          {(delivery || !everyone) && <small>{delivery ? "Receipt " + gift.receipt : "Minecraft UUID " + gift.uuid}</small>}
          {gift.original && <small>Original gift {gift.original}</small>}
        </div>
        {!delivery ? <>
          {everyone ? <>
            <p>The design and amount will be public. Each profile can receive this gift once per device, including players who join later. Gifts to everyone cannot be undone.</p>
            <label className="everyone-confirm"><input type="checkbox" checked={acknowledged} disabled={locked}
              onChange={e=>acknowledge(e.target.checked)}/>I want to send {gift.coins.toLocaleString()} coins to each player.</label>
          </> : <>
          {mode !== "give" && <p className="coin-warning">
            {mode === "undo" && "An unclaimed gift will be cancelled. "}
            The balance stops at zero. Future rewards and unlocked items are unaffected. Requires Morn 0.9.43 or later.
          </p>}
          <p>GitHub publishes the amount and a hash of the player’s UUID. If a browser opens, confirm the commit as the repository owner.</p>
          </>}
          <button type="button" className="account-primary" disabled={locked || (everyone && !acknowledged)} onClick={() => void perform("send")}>{action.confirm}</button>
        </> : <>
          <p role="status">{published && <Check size={15}/>} {descriptions[delivery]}</p>
          {!published && <>
            <button type="button" className="account-primary" disabled={locked} onClick={() => void perform("status")}>Check delivery</button>
            <button type="button" className="account-secondary" disabled={locked} onClick={() => void perform("browser")}>
              <ArrowUpRight size={14}/>Open same receipt on GitHub
            </button>
          </>}
        </>}
        <button type="button" className="account-secondary" disabled={locked} onClick={() => reset(mode, !delivery)}>{delivery ? "New request" : "Edit"}</button>
      </>}
      {busy && <p role="status"><LoaderCircle size={14} className="auth-spin"/> Working…</p>}
      {error && <div className="account-error" role="alert">{error}</div>}
    </form>}
  </div>
}
