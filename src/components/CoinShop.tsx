import { Check, Coins } from "lucide-react"
import flight from "../../companion/shop.json"
import type { CloakCollection } from "../lib/engine"

type Wings = typeof flight[number]
type Props = {
  signedIn: boolean
  points: number | undefined
  collection: CloakCollection | undefined
  selected: Wings
  disabled: boolean
  select: (id:string)=>void
  apply: ()=>void
}

// The thumbnail and the rotating preview use the exact blocks worn in game.
function WingPrint({ item }: { item: Wings }) {
  return <svg viewBox="-18 -7 36 21" shapeRendering="crispEdges" aria-hidden="true">
    {item.boxes.map((box,index)=>
      <rect key={index} x={box[0]!-box[3]!/2} y={-box[1]!-box[4]!/2}
        width={box[3]} height={box[4]} fill={"#"+box[6]!.toString(16).padStart(6,"0")}/>)}
  </svg>
}

export function CoinShop({ signedIn, points, collection, selected, disabled, select, apply }: Props) {
  const owned = (item:Wings) => !!collection?.shopOwned?.includes(item.customId)
  const wearing = (item:Wings) => collection?.shopEquipped === item.customId
  const pending = points === undefined || !collection?.shopOwned
  const needed = Math.max(0, selected.price - (points ?? 0))
  const label = !signedIn ? "Sign in to shop" : pending ? "Loading shop…"
    : wearing(selected) ? "Unequip wings" : owned(selected) ? "Equip wings"
    : needed ? "Earn " + needed + " more coins" : "Unlock for " + selected.price + " coins"
  return <section className="box stack flight-shop" aria-label="Morn coin shop">
    <div className="row wrap">
      <h3 className="grow">Wings</h3>
      {signedIn && points !== undefined && <strong className="creator-points" aria-live="polite">
        <Coins size={15}/>{points} coins
      </strong>}
    </div>
    <div className="flight-grid">
      {flight.map(item=>
        <button key={item.customId} aria-pressed={item.customId===selected.customId}
          onClick={()=>select(item.customId)}>
          <WingPrint item={item}/>
          <b>{item.name}</b>
          <small>{wearing(item)?<><Check size={12}/> Equipped</>:owned(item)?"Owned":item.price+" coins"}</small>
        </button>)}
    </div>
    <div className="row wrap">
      <div className="grow"><b>{selected.name}</b><small>{selected.description}</small></div>
      <button className={wearing(selected)?"soft":"primary"} onClick={apply}
        disabled={signedIn && (disabled || pending || (!owned(selected) && needed>0))}>{label}</button>
    </div>
    <small>Preview for free. Unlock once per profile on this device. Equip before launching with Morn Companion
      or switch owned wings in the locker with Right Shift. Wings are cosmetic and don’t grant flight.</small>
    <small>Other Morn players see your wings in shared Morn LAN worlds and on servers with Morn Presence.</small>
  </section>
}
