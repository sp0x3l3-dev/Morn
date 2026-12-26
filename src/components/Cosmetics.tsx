import { useEffect, useState } from "react"
import { ArrowUpRight, Check, Dices, Pipette, RotateCcw, Save } from "lucide-react"
import { clean, dress, palette, wingArt, type Design } from "../lib/cosmetics"
import { run, type Skin } from "../lib/engine"
import { useUi } from "../lib/store"

const art = {
  headset: ["    222222    ","   21    12   ","  21      12  ","  2        2  "," 222      222 "," 232      232 "," 2W2      2W2 "," 121      121 ","  1        1  "],
  crown: ["      WW      "," 2    33    2 "," 32  2332  23 "," 23223WW32232 "," 123332233321 ","  2222222222  ","  1111111111  "],
  visor: ["  1111111111  "," 122222222221 "," 1WW3232WW321 "," 123232323231 ","  1111  1111  ","    1    1    "],
  scarf: ["  1111111111  ","  3333333333  ","  2222222222  ","  1122211111  ","    232       ","    2W2       ","    222       ","    121       "],
  pendant: ["  W        W  ","  3W      W3  ","   3W    W3   ","    3W  W3    ","     2332     ","    23WW32    ","     2332     ","      11      "],
  shoes: ["  2222        ","  2332W       ","  22223W      ","  12112222    ","  2222233332  ","  WWWWWWWWWW  ","  1111111111  "],
  ears: [" 11        11 "," 131      131 "," 1321    1231 "," 13W211112W31 "," 122333333221 ","  1211111121  "],
  halo: ["     WWWW     ","  W33    33W  "," 3          3 ","  233    332  ","     2222     ","              "],
  horns: ["   3      3   ","  3        3  "," 23        32 ","  1W      W1  ","  231    132  ","   W21  12W   ","    12  21    "],
  ...wingArt,
}

function PreviewIcon({ item, colour }: { item: keyof typeof art; colour: string }) {
  const shape = art[item]
  const colours = palette(colour)
  return <svg aria-hidden="true" viewBox={"0 0 " + shape[0].length + " " + shape.length} shapeRendering="crispEdges">
    {shape.map((row,y) => [...row].map((c,x) => c !== " " &&
      <rect key={y*32+x} x={x} y={y} width={1} height={1} fill={colours[c]}/>))}
  </svg>
}
const options = [
  ["hat","headset","Headset"], ["hat","visor","Visor"], ["hat","crown","Crown"],
  ["collar","scarf","Scarf"], ["collar","pendant","Pendant"], ["shoes","shoes","Kicks"],
  ["wings","dusk","Dusk wings"], ["wings","frost","Ice wings"], ["crest","ears","Cat ears"], ["crest","halo","Halo"], ["crest","horns","Onyx horns"],
] as const
const colours = ["#ff4285","#ff8752","#ffce54","#43dfab","#56cfff","#a58aff","#f9efff","#61647a"]

export function Cosmetics({ original, variant, preview, saved, busy }: {
  original: string; variant: Skin["variant"]; preview: (image: string) => void
  saved: (id: string) => void; busy: boolean
}) {
  const [look, change] = useState(clean)
  const [name, label] = useState("")
  const [rendered, ready] = useState<{ look: Design; original: string; image: string }>()
  const [saving, wait] = useState(false)
  const { go, notify } = useUi()
  const changed = Boolean(look.hat || look.collar || look.shoes || look.crest || look.wings)
  const valid = rendered?.look === look && rendered.original === original
  useEffect(() => {
    if (!changed) { preview(""); return }
    let cancelled = false
    void dress(original, look).then(image => {
      if (!cancelled) { ready({ image, look, original }); preview(image) }
    }).catch(() => {
      if (!cancelled) { preview(""); notify("Couldn’t draw this outfit. Try a different skin.") }
    })
    return () => { cancelled = true }
  }, [changed, look, original, preview, notify])
  function tile([slot,id,title]: typeof options[number]) {
    const active = slot === "shoes" ? look.shoes : look[slot] === id
    return <button type="button" key={id} className="cosmetic-item" aria-pressed={active}
      onClick={() => change({ ...look, [slot]: slot === "shoes" ? !active : active ? "" : id })}>
      <PreviewIcon item={id} colour={look.colour}/>{title}
      {active && <Check size={12}/>}
    </button>
  }
  async function save() {
    if (!valid || !changed || saving) return
    wait(true)
    const result = await run("skinDesign","", {
      image: rendered.image, original, variant, name: name.trim() || "Morn outfit",
      extended: !!(look.wings || look.crest),
    })
    wait(false)
    if (result) saved(result)
  }
  return <div className="box stack cosmetic-studio">
    <div className="row">
      <h3 className="grow">Outfit studio</h3>
      <button className="tool" title="Shuffle outfit" aria-label="Shuffle outfit" disabled={saving} onClick={() => {
        function pick<T>(items: readonly T[]) { return items[Math.floor(Math.random()*items.length)]! }
        change({ colour: pick(colours), hat: pick(["headset","visor","crown"] as const),
          collar: pick(["scarf","pendant"] as const), shoes: Math.random() < .65,
          wings: pick(["frost","dusk"] as const), crest: pick(["halo","ears","horns",""] as const) })
      }}><Dices/></button>
      <button className="tool" disabled={saving || !changed} title="Reset outfit" aria-label="Reset outfit"
        onClick={() => change(clean)}><RotateCcw/></button>
    </div>
    <div className="swatches" role="group" aria-label="Accessory colour">
      {colours.map(colour => <button key={colour} aria-label={"Use " + colour} aria-pressed={look.colour === colour}
        style={{ backgroundColor: colour }} onClick={() => change({ ...look, colour })}/>)}
      <label title="Custom colour" style={{ color: colours.includes(look.colour) ? undefined : look.colour }}>
        <Pipette size={16}/><input type="color" value={look.colour} aria-label="Custom colour"
          onChange={e => change({ ...look, colour: e.target.value })}/>
      </label>
    </div>
    <div className="section-line"><b>Wearables</b><small>No mod needed</small></div>
    <div className="cosmetic-grid">{options.slice(0,6).map(tile)}</div>
    <div className="section-line">
      <b>3D accessories</b>
      <button className="page-link" onClick={() => go("Discover",undefined,"mod",
        { project_id:"mfzaZK3Z", project_type:"mod", title:"Ears" })}>Get Ears <ArrowUpRight/></button>
    </div>
    <div className="cosmetic-grid extras">{options.slice(6).map(tile)}</div>
    <small>For the sculpted models, enable Morn Companion in Emotes on Fabric 26.3. Ears shows simpler wings, ears and halos. Horns need Morn Companion. Save and equip your outfit to share it.</small>
    <input value={name} onChange={e => label(e.target.value)} placeholder="Outfit name" aria-label="Outfit name" maxLength={50}/>
    <button className="primary" disabled={busy || saving || !valid || !changed} onClick={() => void save()}>
      <Save/>{saving ? "Saving outfit…" : "Save as new skin"}
    </button>
    <small>Saved locally with a copy of the original. Equip separately to change your Minecraft skin.</small>
  </div>
}
