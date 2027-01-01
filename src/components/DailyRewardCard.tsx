import { useState } from "react"
import { GiftCard } from "./GiftCard"
import type { QueryClient } from "@tanstack/react-query"
import { GiftHero } from "./GiftHero"
import type { CreatorBalance } from "../lib/engine"

// Crediting is atomic in the launcher. Only acknowledge this exact profile's
// cached result once, including under React StrictMode and cached remounts.
export function consumeCredit(client: QueryClient, id: string, result?: CreatorBalance) {
  const key = ["morn", "dailyPoints", id, {}]
  if (!id || (!result?.credited && !result?.gift && !result?.removed) || client.getQueryData(key) !== result) return false
  client.setQueryData(key, { ...result, credited: false, gift: undefined, removed: undefined })
  return true
}

function GiftGallery({ name, gift }: { name: string; gift: NonNullable<CreatorBalance["gift"]> }) {
  const [page, show] = useState(0)
  const cards = gift.cards ?? []
  const ordinary = gift.coins - cards.reduce((sum, entry) => sum + entry.coins, 0)
  const total = cards.length + Number(ordinary > 0)
  const index = Math.min(page, total - 1)
  const current = cards[index]
  return <>
    {current ? <GiftCard key={index} name={name} gift={current}/> :
      <GiftHero name={name} gift={{ coins: ordinary, newYear: gift.newYear }}/>}
    {total > 1 && <div className="row card-navigation">
      <button className="soft" disabled={index === 0} onClick={()=>show(index-1)}>Previous</button>
      <span className="grow">Gift {index+1} of {total}</span>
      <button className="soft" disabled={index+1 === total} onClick={()=>show(index+1)}>Next</button>
    </div>}
  </>
}

export function RewardSummary({ name, balance }: { name: string; balance: CreatorBalance }) {
  const { points, cost, owned, daily } = balance
  const remaining = Math.max(0, cost - points)
  return <>
    {balance.removed && !balance.credited && !balance.gift ? <div className="daily-hero">
      <h2 id="daily-title">Balance updated</h2>
      <p>Morn’s owner adjusted {name}’s coin balance.</p>
    </div> : balance.gift ? <GiftGallery name={name} gift={balance.gift}/> : <div className="daily-hero">
      <svg viewBox="0 0 112 80" width="112" height="80" aria-hidden="true">
        <g fill="var(--sun)">
          <path d="M11 17h3v5h5v3h-5v5h-3v-5H6v-3h5zM96 47h3v5h5v3h-5v5h-3v-5h-5v-3h5z"/>
          <path d="M20 59h4v4h-4zM87 10h4v4h-4z"/>
        </g>
        <path fill="#ba6120" d="M42 13h28v5h9v9h5v31h-5v9h-9v5H42v-5h-9v-9h-5V27h5v-9h9z"/>
        <path fill="#ffca50" d="M42 8h28v5h9v9h5v29h-5v9h-9v5H42v-5h-9v-9h-5V22h5v-9h9z"/>
        <path fill="#fff09d" d="M42 8h28v5H42v5h-5v5h-4v13h-5V22h5v-9h9z"/>
        <circle cx="56" cy="36" r="22" fill="#ed9228"/>
        <path d="M42 44V29l7 7 7-9 7 9 7-6v15" stroke="#fff5bc" strokeWidth="4" strokeLinejoin="round" fill="none"/>
        <circle cx="66" cy="25" r="3" fill="#fff5bc"/>
      </svg>
      <h2 id="daily-title">Daily reward</h2>
      <strong>+{daily} coins</strong>
      <p>Added to {name}’s balance</p>
    </div>}
    <div className="daily-total">
      {balance.gift && balance.credited && <div className="row gift-daily">
        <span className="grow">Daily reward</span><span>+{daily} coins</span>
      </div>}
      {!!balance.removed && <div className="row">
        <span className="grow">Owner adjustment</span><span>−{balance.removed.toLocaleString()} coins</span>
      </div>}
      <div className="row"><b className="grow">Your balance</b><b>{points} coins</b></div>
      {!owned && <progress aria-label="Bundle progress" value={Math.min(points, cost)} max={cost}/>}
      <small>{owned ? "You own the VidavAFK bundle." : remaining
        ? remaining + " more coins for the VidavAFK cape and cat."
        : "You can unlock the cape and cat for " + cost + " coins."}</small>
    </div>
    <small>Next daily reward at 00:00 UTC</small>
  </>
}
