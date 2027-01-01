import { Check, Coins } from "lucide-react"
import { boneIndex } from "../lib/outfitStage"
import type { CloakCollection, Outfit } from "../lib/engine"

type Props = {
  offers: Outfit[]
  signedIn: boolean
  points: number | undefined
  collection: CloakCollection | undefined
  selected: Outfit
  disabled: boolean
  select: (item:Outfit)=>void
  apply: ()=>void
}

// The thumbnail and the rotating preview use the exact blocks worn in game.
function SetPrint({ item }: { item: Outfit }) {
  const parts=item.boxes.map(a=>{
    const ch=a[7]!,bone=boneIndex(ch),sign=item.back?-1:1
    const x=(a[0]!+[0,0,-5,5,-1.9,1.9][bone]!)*sign
    const y=-a[1]!+(bone>=4?12:bone>=2?2:0)
    return {x,y,z:sign*a[2]!,w:a[3]!,h:a[4]!,rgb:a[6]!}
  }).sort((a,b)=>b.z-a.z)
  return <svg viewBox="-20 -17 40 43" shapeRendering="crispEdges" aria-hidden="true">
    <rect x="-4" y="-8" width="8" height="8" fill="#66524a"/>
    {!item.back&&<path d="M-3 -3h2v1h-2zm4 0h2v1H1z" fill="white"/>}
    {parts.map(({x,y,w,h,rgb},i)=>
      <rect key={i} x={x-w/2} y={y-h/2} width={w} height={h} fill={"#"+rgb.toString(16).padStart(6,"0")}/>)}
  </svg>
}

export function CoinShop({ offers, signedIn, points, collection, selected, disabled, select, apply }: Props) {
  const owned = (item:Outfit) => !!collection?.shopOwned?.includes(item.customId)
  const wearing = (item:Outfit) => collection?.shopEquipped === item.customId
  const pending = points === undefined || !collection?.shopOwned
  const needed = Math.max(0, selected.price - (points ?? 0))
  const label = !signedIn ? "Sign in to shop" : pending ? "Loading shop…"
    : wearing(selected) ? "Unequip outfit" : owned(selected) ? "Equip outfit"
    : needed ? "Earn " + needed + " more coins" : "Unlock for " + selected.price + " coins"
  return <section className="box stack flight-shop" aria-label="Morn coin shop">
    <div className="row wrap">
      <h3 className="grow">Animated outfits</h3>
      {signedIn && points !== undefined && <strong className="creator-points" aria-live="polite">
        <Coins size={15}/>{points} coins
      </strong>}
    </div>
    <div className="flight-grid">
      {offers.map(item=>
        <button key={item.customId} aria-pressed={item.customId===selected.customId}
          onClick={()=>select(item)}>
          <SetPrint item={item}/>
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
      or switch sets with Right Shift → Outfits. The sets change appearance only.</small>
    <small>Other Morn players see your outfit in shared Morn LAN worlds and on servers with Morn Presence.</small>
  </section>
}
