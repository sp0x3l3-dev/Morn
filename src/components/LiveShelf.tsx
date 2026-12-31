import { Check } from "lucide-react"
import type { LiveItem } from "../lib/engine"

type Props = {
  items: LiveItem[]
  selected: string
  equipped: boolean
  signedIn: boolean
  disabled: boolean
  pick: (item: LiveItem | null) => void
  toggle: () => void
}

export function LiveShelf({items, selected, equipped, signedIn, disabled, pick, toggle}: Props) {
  if (!items.length) return null
  const current = items.find(item => item.id === selected)
  return <section className="box stack" aria-label="Creator items">
    <div className="row"><h3 className="grow">Creator items</h3><small>Free · {items.length}</small></div>
    <div className="locker-tiles">
      {items.map(item => <button key={item.id} aria-pressed={current === item} onClick={() => pick(item)}>
        <img className="locker-thumb" style={{objectFit:"contain"}} src={item.image} alt=""/>
        <span>{item.name}</span>
        {current === item && equipped && <i aria-label="Equipped"><Check size={12}/></i>}
      </button>)}
    </div>
    {current && <div className="row wrap">
      <button className="soft" onClick={() => pick(null)}>Reset preview</button>
      <button className="primary grow" disabled={signedIn && disabled} onClick={toggle}>
        {!signedIn ? "Sign in to equip" : equipped ? "Unequip" : current.model ? "Equip pet" : "Equip cloak"}
      </button>
    </div>}
    <small>Choose an item to preview it. Morn Companion loads your selection the next time you start Minecraft.</small>
  </section>
}
