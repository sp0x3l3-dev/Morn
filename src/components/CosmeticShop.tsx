import { Check, Coins, RotateCcw, ShoppingBag, Music, Sparkles, Play } from "lucide-react"
import { closet, ownsItem, shopStart, shopEnd } from "../lib/locker"
import { useState } from "react"
import { paidEmotes, ownsEmote } from "../lib/emoteShop"
import { emotePreviews, previewClip, type EmoteClip } from "../lib/emotePreview"
import { EmotePreview } from "./EmotePreview"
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
  buyEmote: (id:number) => void
  equip: () => void
}

const details = [
  "Frosted tips and polished teal ear guards.",
  "Gold frames with sunset gradient lenses.",
  "A tiny companion perched on your head.",
  "Layered feathers that move with your shoulders."
]

export function CosmeticShop({wallet,owner,chosen,equipped,blocked,choose,buy,buyEmote,equip}:ShopProps) {
  const [playingPreview,showPreview]=useState<EmoteClip>()
  const [category,setCategory]=useState("All")
  const [query,setQuery]=useState("")
  const [unownedOnly,setUnownedOnly]=useState(false)
  const filtered=paidEmotes.filter(offer=>(category==="All"||offer.category===category) &&
    (!unownedOnly||!ownsEmote(offer.id,wallet?.emoteOwned)) &&
    (offer.name+" "+offer.description).toLowerCase().includes(query.trim().toLowerCase()))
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
          <button className="soft" aria-label={"Preview "+offer.name} onClick={()=>showPreview(previewClip(offer.id))}><Play size={15}/> Preview emote</button>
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
    <div className="section-line"><h3><Music size={17}/> Premium emotes</h3><small>{paidEmotes.length} premium · 8 free</small></div>
    <small>Preview any emote without signing in. Purchases require a Minecraft profile and coins.</small>
    <details>
      <summary>Free emote previews (8)</summary>
      <div className="stack">
        {emotePreviews.slice(0,8).map(clip=><div className="row" key={clip.id}>
          <b className="grow">{clip.name}</b>
          <button className="soft" aria-label={"Preview "+clip.name} onClick={()=>showPreview(clip)}><Play size={14}/> Preview</button>
        </div>)}
      </div>
    </details>
    <div className="row">
      <input aria-label="Search emotes" placeholder="Search emotes" value={query} onChange={event=>setQuery(event.target.value)}/>
      <select aria-label="Emote category" value={category} onChange={event=>setCategory(event.target.value)}>
        {["All","Dances","Gestures","Props","Effects"].map(name=><option key={name}>{name}</option>)}
      </select>
    </div>
    <label className="row"><input type="checkbox" checked={unownedOnly} onChange={event=>setUnownedOnly(event.target.checked)}/> Show locked emotes only</label>
    <div className="stack">
      {!filtered.length&&<small>No matching emotes.</small>}
      {filtered.map(offer=>{
        const unlocked=ownsEmote(offer.id,wallet?.emoteOwned)
        const missing=Math.max(0,offer.price-(wallet?.coins??0))
        return <div className="box stack" key={offer.id}>
          <div className="section-line"><b><Sparkles size={15}/> {offer.name}</b><span><Coins size={14}/> {offer.price} coins</span></div>
          <small>{offer.category} · {offer.description}</small>
          {unlocked?<span className="shop-owned"><Check size={14}/> Owned · Press B in game</span>:
            <button className="primary" disabled={blocked||!wallet||missing>0} onClick={()=>buyEmote(offer.id)}>
              {!wallet?"Sign in to unlock":missing>0?"Earn "+missing+" more coins":"Unlock for "+offer.price+" coins"}
            </button>}
        </div>
      })}
    </div>
    <small>Earn coins as you play with Morn Companion. Purchases stay with this Minecraft profile and instance. Premium emotes require coins for every profile.</small>
    {playingPreview&&<EmotePreview key={playingPreview.id} clip={playingPreview} close={()=>showPreview(undefined)}/>}
  </section>
}
