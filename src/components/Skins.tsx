import { applyBundle, chooseItem, closet, emptyFit, displayedGear, equipItem, ownsBanner, ownsItem, shopStart } from "../lib/locker"
import { useMemo, useState } from "react"
import { supportsCompanion } from "../lib/home"
import { paidEmotes, ownsEmote } from "../lib/emoteShop"
import { Check, Plus, RefreshCw, Search, Shirt, UserRound, X } from "lucide-react"
import { authCall, describeError, useAccounts, type Player } from "../lib/auth"
import { useUi } from "../lib/store"
import { run, useRead, useDashboard, type Fit, type Skin } from "../lib/engine"
import type { ModelClothes } from "../lib/skinStage"
import { Status, Dialog } from "./Shared"
import { GameAppearance } from "./GameAppearance"
import { CosmeticShop } from "./CosmeticShop"
import { Cosmetics } from "./Cosmetics"
import { SkinStage } from "./SkinStage"

function AddSkin({ close, choose }: { close: () => void; choose: (id: string) => void }) {
  const [name, setName] = useState("")
  const [tags, setTags] = useState("")
  const [variant, change] = useState("classic")
  const [busy, wait] = useState(false)
  async function add(find: boolean) {
    wait(true)
    const result = find ? await run("skinFind", "", { name: name.trim(), tags })
      : await run("skinFile", "", { name: name.trim(), tags, variant })
    wait(false)
    if (result) { choose(result); close() }
  }
  return <Dialog title="Add skin" close={close}>
    <label>Skin name or Java username<input value={name} maxLength={60} onChange={e => setName(e.target.value)}/></label>
    <label>Tags<input value={tags} onChange={e => setTags(e.target.value)}/></label>
    <div className="row wrap">
      <select aria-label="Arm model for imported PNG" value={variant} onChange={e => change(e.target.value)}>
        <option value="classic">Classic</option><option value="slim">Slim</option>
      </select>
      <button className="primary" disabled={busy || !name.trim()} onClick={() => void add(false)}>Import PNG</button>
      <button className="soft" disabled={busy || !name.trim()} onClick={() => void add(true)}>Find by username</button>
    </div>
    <p>New skins appear in your saved list. Preview one before equipping it.</p>
  </Dialog>
}

function EditSkin({ item, onDelete }: { item: Skin; onDelete: () => void }) {
  return <details>
    <summary>Edit saved skin</summary>
    <form className="stack" onSubmit={async e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      await run("saveSkin", "", { skin: item.id, name: String(form.get("name")).trim(), tags: String(form.get("tags")) })
    }}>
      <label>Name<input required maxLength={60} pattern=".*\S.*" name="name" defaultValue={item.name}/></label>
      <label>Tags<input name="tags" defaultValue={item.tags}/></label>
      <div className="row">
        <button className="soft">Save</button>
        <button type="button" className="soft danger" onClick={async () => {
          if (await confirm("Delete this saved skin from Morn?") &&
            await run("skinDelete", "", { skin: item.id }) !== undefined) onDelete()
        }}>Delete</button>
      </div>
    </form>
  </details>
}

export function Skins() {
  const accounts = useAccounts()
  const player = accounts.data?.accounts.find(p => p.active && p.signedIn && !p.removing)
  return <Wardrobe key={player?.profile.id ?? "guest"} player={player} />
}

function Wardrobe({ player }: { player: Player | undefined }) {
  const { open, notify } = useUi()
  const saved = useRead("skins", "", {})
  const [panel, show] = useState<"skins" | "cosmetics" | "cloaks" | "shop" | "game">("skins")
  const studio = panel === "cosmetics" || panel === "shop"
  function switchPanel(value: typeof panel) {
    if (value === panel) return
    show(value)
    tryItem(-1)
    face({back:value==="cloaks"})
  }
  const {data:dashboard}=useDashboard()
  const selectedId=useUi(s=>s.selected.id)
  const targets=dashboard?.instances.filter(i=>i.loader!=="Vanilla")??[]
  const [instance,target]=useState(selectedId)
  const item=targets.find(i=>i.id===instance)??targets.find(supportsCompanion)??targets[0]
  const eligible=supportsCompanion(item)
  const enabled=!!item&&!!dashboard?.companions?.includes(item.id)
  const locker=useRead("locker",item?.id??"",{},eligible&&studio)
  const profile = player?.profile
  const account = profile?.id ?? ""
  const custom=useRead("customCloaks",account,{},!!player&&panel==="cloaks")
  const [customPick,pickCustom]=useState<string | null>(null)
  const [cloakName,setCloakName]=useState("")
  const customId=customPick??custom.data?.equipped??""
  const customCape=custom.data?.items.find(c=>c.id===customId)
  const shop=useRead("shop",item?.id??"",{account},!!player&&eligible&&studio)
  const wallet=eligible && player ? shop.data : undefined
  const raw=locker.data??emptyFit
  const owner=ownsBanner(account)
  const fit=useMemo(()=>({...raw,gear:raw.gear.filter(n=>ownsItem(n,owner,wallet?.owned))}),[raw,owner,wallet?.owned])
  const [chosen,tryItem]=useState(-1)
  function inspect(n:number){
    tryItem(n)
    face({back:closet[n]?.slot==="back"})
  }
  const blocked=!!dashboard?.job||!eligible||!locker.data||locker.isFetching||
    (!!player && (!wallet||shop.isFetching||shop.isError))
  async function save(next:Fit){
    if(!item||busy||blocked)return
    wait(true)
    try{
      if(await run("saveLocker",item.id,{...next,account})){
        await locker.refetch()
        tryItem(-1)
        notify("Locker saved for "+item.name+".")
      }
    }finally{wait(false)}
  }
  async function purchase(id=chosen){
    const emote=paidEmotes.find(offer=>offer.id===id)
    const model=emote??closet[id]
    const price=emote?.price??wallet?.prices[id-shopStart]
    if(!item||!wallet||!model||busy||blocked||price===undefined||wallet.coins<price||
      (emote?ownsEmote(id,wallet.emoteOwned):ownsItem(id,owner,wallet.owned)))return
    if(!window.confirm("Unlock "+model.name+" for "+price+" coins in "+item.name+"? You’ll have "+(wallet.coins-price)+" left."))return
    wait(true)
    try{
      const result=await run("buyCosmetic",item.id,{account,item:id})
      await shop.refetch()
      if(result)notify(model.name+(emote?" is available in the in-game Emotes menu.":" is now in your locker."))
    }finally{wait(false)}
  }
  const [adding, add] = useState(false)
  const [filter, search] = useState("")
  const [id, select] = useState("")
  const [previewCape, tryCape] = useState<string | null>(null)
  const [turn, face] = useState({ back: false })
  const [busy, wait] = useState(false)
  const worn = profile?.skins.find(s => s.active)
  const capes = profile?.capes ?? []
  const equipped = capes.find(c => c.active)?.id ?? ""
  const capeId = previewCape === "" || capes.some(c => c.id === previewCape) ? previewCape : equipped
  const cape = capes.find(c => c.id === capeId)
  const selected = saved.data?.find(s => s.id === id) ?? (!profile ? saved.data?.[0] : undefined)
  const current = useRead("skinTexture", account,
    { kind: "skin", texture: worn?.id ?? "", revision: worn?.url ?? "" }, !!profile && !selected)
  const cloth = useRead("skinTexture", account,
    { kind: "cape", texture: cape?.id ?? "", revision: cape?.url ?? "" }, !!cape)
  const skin = selected ?? (profile ? current.data : undefined)
  const image = skin?.image
  const wornGear=useMemo(()=>displayedGear(fit,owner),[fit,owner])
  const gear=useMemo(()=>panel==="skins"||panel==="cloaks"?[]:chosen<0||wornGear.includes(chosen)?wornGear:chooseItem(wornGear,chosen),[panel,wornGear,chosen])
  const variant = skin?.variant ?? "classic"
  const capeImage = panel==="cloaks" ? customCape?.image??null : cape ? cloth.data?.image ?? null : null
  const clothes = useMemo<ModelClothes | null>(() => image ? { image, variant, gear, cape: capeImage } : null,
    [image, variant, gear, capeImage])
  const preview = chosen>=0 || !!selected || capeId !== equipped || panel==="cloaks"
  const matches = saved.data?.filter(s => (s.name + " " + s.tags).toLowerCase().includes(filter.trim().toLowerCase()))
  function choose(next: string) { show("skins"); tryItem(-1); select(next); face({ back: false }) }
  function reset() { choose(""); tryCape(null) }
  async function equip(kind: "skin" | "cape") {
    if (!profile) return open("account")
    const action = kind === "skin" ? "Equip " + selected?.name : cape ? "Equip " + (cape.alias || "cape") : "Remove cape"
    if (!await confirm(action + " on " + profile.name + "?")) return
    wait(true)
    try {
      if (kind === "skin" && selected) {
        if (await run("skinApply", "", { account, skin: selected.id }) !== undefined) {
          choose("")
          notify("Skin applied.")
        }
      } else if (kind === "cape") {
        if (await run("cape", "", { account, cape: cape?.id ?? null }) !== undefined) {
          tryCape(null)
          notify(cape ? "Cape equipped." : "Cape removed.")
        }
      }
    } finally { wait(false) }
  }
  return <>
    <div className="row">
      <h1 className="grow">{panel==="skins"?"Skins":panel==="shop"?"Shop":"Locker"}</h1>
      {profile && <button className="soft" disabled={busy || player.refreshing} onClick={async () => {
        wait(true)
        try { await authCall("refresh_account", { accountId: account }); reset() }
        catch (error) { notify(describeError(error)) }
        finally { wait(false) }
      }}><RefreshCw/>Refresh profile</button>}
      <button className="primary" onClick={() => add(true)}><Plus/>Add skin</button>
    </div>
    <div className={panel==="skins"?"wardrobe":"wardrobe locker-page"}>
      <SkinStage clothes={clothes} turn={turn} title={selected?.name ?? profile?.name ?? "Skin"} preview={preview}>
        {!image && <div className="skin-info" role="status">
          {profile ? current.error ? "Skin unavailable" : "Loading your skin…" :
            saved.isLoading ? "Loading saved skins…" : <>
              <strong>See your Minecraft skin here</strong>
              <button className="primary" onClick={() => open("account")}>Sign in to Minecraft</button>
              <button className="soft" onClick={() => add(true)}>Preview a saved PNG</button>
            </>}
        </div>}
      </SkinStage>
      <aside className="stack skin-options">
        <div className="period wardrobe-mode">
          <button aria-pressed={panel==="skins"} onClick={() => switchPanel("skins")}>Skins</button>
          <button aria-pressed={panel==="cosmetics"} onClick={() => switchPanel("cosmetics")}>Cosmetics</button>
          <button aria-pressed={panel==="cloaks"} onClick={() => switchPanel("cloaks")}>My cloaks</button>
          <button aria-pressed={panel==="shop"} onClick={() => switchPanel("shop")}>Shop</button>
          <button aria-pressed={panel==="game"} onClick={() => switchPanel("game")}>In game</button>
        </div>
        {panel!=="skins"&&panel!=="cloaks"&&item&&<select aria-label="Locker instance" value={item.id}
          onChange={e=>{target(e.target.value);inspect(-1)}} disabled={busy}>
          {targets.map(i=><option key={i.id} value={i.id}>{i.name} · {i.loader} {i.version}</option>)}
        </select>}
        {studio&&eligible&&locker.error&&<Status query={locker}/>}
        {studio&&eligible&&player&&shop.error&&<Status query={shop}/>}
        {panel==="cloaks"?<section className="box stack">
          <div className="row"><h3 className="grow">My custom cloaks</h3><small>{custom.data?.items.length??0} / 16</small></div>
          {!player?<button className="primary" onClick={()=>open("account")}>Sign in to import cloaks</button>:<>
            <p>Import a Cape Studio .morncloak file or an 80×128 PNG. Your designs belong to this Minecraft profile.</p>
            <label>Cloak name (optional)<input value={cloakName} maxLength={48} onChange={e=>setCloakName(e.target.value)} placeholder="Use name from file"/></label>
            <button className="primary" disabled={busy||!!dashboard?.job||(custom.data?.items.length??0)>=16} onClick={async()=>{
              wait(true)
              try { const result=await run("importCloak",account,{name:cloakName}); if(result){await custom.refetch();pickCustom(result.items.at(-1)?.id??"");setCloakName("");face({back:true})} } finally {wait(false)}
            }}><Plus size={16}/>Import cloak</button>
            <Status query={custom}/>
            <div className="locker-tiles">{custom.data?.items.map(c=><button key={c.id} aria-pressed={customId===c.id} onClick={()=>{pickCustom(c.id);face({back:true})}}>
              <img className="locker-thumb" src={c.image} alt="" style={{objectFit:"contain",imageRendering:"pixelated"}}/><span>{c.name}</span>
              {custom.data?.equipped===c.id&&<i aria-label="Equipped"><Check size={12}/></i>}
            </button>)}</div>
            {customCape&&<div className="row wrap">
              <button className="primary grow" disabled={busy||!!dashboard?.job} onClick={async()=>{
                wait(true)
                try {const next=custom.data?.equipped===customCape.id?null:customCape.id; if(await run("equipCloak",account,{cloak:next})){await custom.refetch();pickCustom(next??"");notify(next?"Custom cloak equipped.":"Custom cloak removed.")}} finally {wait(false)}
              }}>{custom.data?.equipped===customCape.id?"Unequip":"Equip cloak"}</button>
              <button className="soft danger" disabled={busy||!!dashboard?.job} onClick={async()=>{
                if(!await confirm("Delete "+customCape.name+" from your cloak collection?"))return
                wait(true);try{if(await run("deleteCloak",account,{cloak:customCape.id})){await custom.refetch();pickCustom(null)}}finally{wait(false)}
              }}>Delete</button>
            </div>}
            <small>Works in supported Fabric versions with Morn Companion. Your imported cloaks also appear in Minecraft’s Morn Locker → Cloaks. Stored privately on this device; other players do not see them.</small>
          </>}
        </section>:panel==="shop"?<>
          {!eligible?<small>Preview emotes for free. Select a supported Fabric 1.21.11, 26.1–26.1.2, 26.2 or 26.3 instance to purchase items.</small>
            :!player?<button className="soft" onClick={()=>open("account")}>Sign in to purchase items</button>
            :dashboard?.job?<small>Finish your current task or close Minecraft to update your locker.</small>
            :!enabled?<button className="soft" onClick={()=>switchPanel("game")}>Enable Morn Companion to wear items in game</button>
            :shop.isLoading?<small>Loading wallet…</small>:null}
          <CosmeticShop wallet={wallet} owner={owner} chosen={chosen} equipped={wornGear}
            choose={inspect} buy={()=>void purchase()} buyEmote={id=>void purchase(id)} equip={()=>void save(equipItem(fit,chosen,owner))} blocked={busy||blocked}/>
        </>:panel==="game"?<GameAppearance key={item?.id} instance={item?.id} name={item?.name} enabled={enabled} eligible={eligible}/> : studio ?
          <Cosmetics key={item?.id} owner={owner} unlocks={wallet?.owned??0} fit={{...fit,gear:wornGear}} chosen={chosen} choose={inspect}
           save={()=>void save(equipItem(fit,chosen,owner))} saveBundle={gear=>void save(applyBundle(fit,gear))} blocked={busy||blocked} enabled={enabled&&eligible}/> : <>
        {profile && <section className="box stack">
          <div className="row"><h3 className="grow">Now wearing</h3>
            {preview && <button className="back" onClick={reset}>Reset preview</button>}
          </div>
          <button className="skin-row" aria-pressed={!preview} onClick={reset}>
            <UserRound size={19}/><span><b className="player-badge">{profile.name}</b>
              <small>{(worn?.variant ?? current.data?.variant ?? "classic").toLowerCase() === "slim" ? "Slim" : "Classic"} · {capes.find(c => c.active)?.alias || (equipped ? "Cape" : "No cape")}</small>
            </span>{!preview && <Check size={16}/>}
          </button>
          {!selected && <Status query={current}/>}
        </section>}
        {profile && <section className="box stack">
          <div className="row"><h3 className="grow">Capes</h3><small>{capes.length} owned</small></div>
          {capes.length ? <div className="row wrap">
            {[{id:"",alias:"No cape"}, ...capes].map((item, index) =>
              <button key={item.id} className="soft cape-option" aria-pressed={item.id === capeId}
                onClick={() => { tryCape(item.id); face({ back: true }) }}>
                {item.id === equipped ? <Check aria-label="Equipped"/> : !item.id && <X/>}
                {item.alias || "Cape " + index}
              </button>)}
          </div> : <p>This profile has no capes.</p>}
          {cape && <Status query={cloth}/>}
          {capeId !== equipped && <button disabled={busy || !!cape && !capeImage} className="primary"
            onClick={() => void equip("cape")}>{cape ? "Equip cape" : "Remove cape"}</button>}
        </section>}
        <section className="box stack">
          <div className="row"><h3 className="grow">Saved skins</h3><small>{saved.data?.length ?? 0} saved</small></div>
          <Status query={saved}/>
          {Boolean(saved.data?.length) && <label className="search"><Search size={16}/>
            <input type="search" aria-label="Search skins and tags" placeholder="Search skins and tags"
              value={filter} onChange={e => search(e.target.value)} /></label>}
          {matches?.length ? <div className="skin-list">
            {matches.map(item => <button key={item.id} className="skin-row"
              aria-pressed={selected?.id === item.id} onClick={() => choose(item.id)}>
              <Shirt size={18}/><span><b>{item.name}</b>
                <small>{item.variant === "slim" ? "Slim" : "Classic"}{item.tags && " · " + item.tags}</small>
              </span>{selected?.id === item.id && <Check size={16}/>}
            </button>)}
          </div> : saved.data && (filter ? <p>No matching skins.</p> :
            <button className="skin-empty" onClick={() => add(true)}><Plus size={18}/>Import PNG or find by username</button>)}
          {selected && <>
            <button disabled={busy} className="primary" onClick={() => void equip("skin")}>
              {profile ? "Equip " + selected.name : "Sign in to apply"}</button>
            <EditSkin key={selected.id} item={selected} onDelete={() => choose("")}/>
          </>}
        </section>
        </>}
      </aside>
    </div>
    {adding && <AddSkin close={() => add(false)} choose={next => { search(""); choose(next) }}/>}
  </>
}
