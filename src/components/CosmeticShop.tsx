import { Check, Coins, RotateCcw, ShoppingBag } from "lucide-react"
import { closet, ownsItem, shopStart, shopEnd } from "../lib/locker"
import type { Shop } from "../lib/engine"
import { Thumbnail } from "./Cosmetics"

type ShopProps = {
  wallet: Shop | undefined
  owner: boolean
  chosen: number
  equipped: number[]
  blocked: boolean
  choose: (id:number) => void
  buy: () => void
  equip: () => void
}

const details = [
  "Frosted tips and polished teal ear guards.",
  "Gold frames with sunset gradient lenses.",
  "A tiny companion perched on your head.",
  "Layered feathers that move with your shoulders."
]

export function CosmeticShop({wallet,owner,chosen,equipped,blocked,choose,buy,equip}:ShopProps) {
  const index=chosen-shopStart
  const selected=closet[chosen]
  const owned=ownsItem(chosen,owner,wallet?.owned)
  const price=wallet?.prices[index]
  const shortfall=price===undefined || !wallet ? 0 : Math.max(0,price-wallet.coins)
  return <section className="stack cosmetic-shop">
    <header className="section-line">
      <h3><ShoppingBag size={17}/> Cosmetic shop</h3>
      {wallet&&<b className="shop-balance" aria-live="polite"><Coins size={16}/>{wallet.coins.toLocaleString()} coins</b>}
    </header>
    <div className="shop-shelf">
      {closet.slice(shopStart,shopEnd).map(({name,group},i)=>{
        const id=i+shopStart
        const unlocked=ownsItem(id,owner,wallet?.owned)
        return <button key={id} aria-pressed={id===chosen} onClick={()=>choose(id)}>
          <small>{group}</small>
          <Thumbnail index={id}/>
          <b>{name}</b>
          {unlocked?<span className="shop-owned"><Check size={13}/>{equipped.includes(id)?"Equipped":"Owned"}</span>
            :wallet&&<span><Coins size={13}/>{wallet.prices[i]} coins</span>}
        </button>
      })}
    </div>
    {selected && index>=0 && chosen<shopEnd ? <div className="stack shop-detail">
      <div className="section-line">
        <b>{selected.name}</b>
        <button className="back" onClick={()=>choose(-1)}><RotateCcw size={13}/> Reset preview</button>
      </div>
      <small>{details[index]}</small>
      {owned?<button className="primary" disabled={blocked||!wallet} onClick={equip}>{equipped.includes(chosen)?"Unequip":"Equip"}</button>
        :price!==undefined&&<button className="primary" disabled={blocked||shortfall>0} onClick={buy}>
          {shortfall>0?"Earn "+shortfall+" more coins":"Unlock for "+price+" coins"}
        </button>}
    </div>:<small>Pick an item to try it on. Drag your character to see it from every angle.</small>}
    <small>{owner?"All items are unlocked for your owner profile.":"Earn coins as you play with Morn Companion. Your balance and purchases stay with this profile in the selected instance."}</small>
  </section>
}
