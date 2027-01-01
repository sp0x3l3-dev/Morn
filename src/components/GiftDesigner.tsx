import { useState } from "react"
import { RotateCcw, Shuffle } from "lucide-react"
import { cardOptions, palettes, templates, type CardDesign } from "../lib/giftCards"
import { GiftCard, PixelIcon } from "./GiftCard"

type Props = { design: CardDesign; amount: string; disabled: boolean; change: (next: CardDesign) => void; setAmount: (v: string) => void }

export function GiftDesigner({ design, amount, disabled, change, setAmount }: Props) {
  const [panel, show] = useState("Message")
  const [replay, play] = useState(0)
  const patch = (value: Partial<CardDesign>) => change({ ...design, ...value })
  function shuffle() {
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!
    const [,background,accent] = pick(palettes)
    patch({ background, accent, art: pick(cardOptions.art), motion:pick(cardOptions.motion),
      border:pick(cardOptions.border), effect:pick(cardOptions.effect), font:pick(cardOptions.font) })
  }
  function options(key: keyof typeof cardOptions, title: string) {
    return <label>{title}
      <select value={design[key]} onChange={e=>patch({[key]:e.target.value})}>
        {cardOptions[key].map(value=><option key={value} value={value}>{value[0]!.toUpperCase()+value.slice(1)}</option>)}
      </select>
    </label>
  }
  return <fieldset className="broadcast-designer" disabled={disabled}>
    <div className="design-preview">
      <div className="design-tools"><b>Live preview</b>
        <button type="button" className="account-small" onClick={()=>play(replay+1)}><RotateCcw size={13}/>Replay</button>
      </div>
      <GiftCard key={[replay,design.art,design.effect,design.motion,design.speed].join("-")}
        gift={{design,coins:/^[1-9]\d{0,9}$/.test(amount) ? Number(amount) : 0}} name="Alex" preview/>
      <small>Each player sees their own name. Previewing never sends coins.</small>
    </div>
    <div className="design-fields">
      <div className="design-pair">
        <label>Coins per player<input id="gift-coins" inputMode="numeric" value={amount}
          autoComplete="off" placeholder="50" onChange={e=>setAmount(e.target.value)}/></label>
        <label>Template<select value="" onChange={e=>{const t=templates[e.target.value]; if(t) change({...t})}}>
          <option value="" disabled>Load preset</option>
          {Object.keys(templates).map(k=><option key={k}>{k}</option>)}
        </select></label>
      </div>
      <div className="design-tools design-tabs">{["Message","Look","Motion"].map(tab=>
        <button type="button" className="account-small" key={tab} aria-pressed={panel===tab} onClick={()=>show(tab)}>{tab}</button>)}</div>
      {panel === "Message" && <>
        <label>Headline<input value={design.title} maxLength={36} onChange={e=>patch({title:e.target.value})}/></label>
        <label>Message<textarea rows={2} maxLength={120} value={design.message}
          onChange={e=>patch({message:e.target.value.replace(/[\r\n]+/g," ")})}/></label>
        <small>Use {"{player}"} for each player’s Minecraft name. {design.message.length}/120</small>
        <label>From<input value={design.sender} maxLength={24} onChange={e=>patch({sender:e.target.value})}/></label>
      </>}
      {panel === "Look" && <>
        <div className="design-tools"><b>Artwork</b><button type="button" className="account-small" onClick={shuffle}><Shuffle size={13}/>Shuffle look</button></div>
        <div className="art-picker">{cardOptions.art.map(art=>
          <button key={art} type="button" aria-label={art} title={art} aria-pressed={art===design.art}
            onClick={()=>patch({art})}><PixelIcon icon={art}/></button>)}</div>
        <div className="palette-picker">{palettes.map(([label,background,accent])=>
          <button type="button" key={label} title={label} aria-label={label} onClick={()=>patch({background,accent})}
            aria-pressed={design.background===background&&design.accent===accent}
            style={{background:`linear-gradient(135deg,${background} 50%,${accent} 50%)`}}/>)}</div>
        <div className="design-pair">{(["background","accent"] as const).map(key=>
          <label className="tint-picker" key={key}>{key==="background"?"Background":"Accent"}
            <input type="color" value={design[key]} onChange={e=>patch({[key]:e.target.value})}/></label>)}</div>
        <div className="design-pair">{options("font","Lettering")}{options("border","Frame")}</div>
      </>}
      {panel === "Motion" && <>
        {options("effect","Particle effect")}
        {options("motion","Artwork animation")}
        {options("speed","Speed")}
        <small>Players with reduced motion see a still card. For a static design, choose None and Still.</small>
      </>}
    </div>
  </fieldset>
}
