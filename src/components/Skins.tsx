import { chooseItem, closet, emptyFit, displayedGear, equipItem, ownsBanner, ownsItem } from "../lib/locker"
import { useEffect, useMemo, useState } from "react"
import { companionMode, supportsCompanion } from "../lib/home"
import { Check, Plus, RefreshCw, Search, X } from "lucide-react"
import { authCall, describeError, useAccounts, type Player } from "../lib/auth"
import { useUi } from "../lib/store"
import { run, useRead, useDashboard, type Fit, type LiveItem, type Skin } from "../lib/engine"
import type { ModelClothes } from "../lib/skinStage"
import { localCapes, type CapePreview } from "../lib/capes"
import { Status, Dialog } from "./Shared"
import { GameAppearance } from "./GameAppearance"
import { LiveShelf } from "./LiveShelf"
import { CoinShop } from "./CoinShop"
import bundledShop from "../../live/shop.json"
import { CreatorCapes } from "./CreatorCapes"
import creatorCape from "../art/vidavafk.png?inline"
import creatorMoon from "../art/vidavafk-moon.png?inline"
import { Cosmetics } from "./Cosmetics"
import { SkinFace } from "./SkinFace"
import { SkinStage } from "./SkinStage"

const creatorPrint = { image: creatorCape, glow: creatorMoon }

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
  const [panel, show] = useState<"skins" | "cosmetics" | "cloaks" | "creators" | "shop" | "game">("skins")
  const studio = panel === "cosmetics"
  const shopping = panel === "shop"
  const [shopPick, pickShop] = useState("")
  function switchPanel(value: typeof panel) {
    if (value === panel) return
    tryCape(null)
    pickLive("")
    show(value)
    tryItem(-1)
    face({back:value==="cloaks"||value==="creators"||(value==="shop"&&featured.back)})
  }
  const {data:dashboard}=useDashboard()
  const selectedId=useUi(s=>s.selected.id)
  const targets=dashboard?.instances.filter(i=>i.loader!=="Vanilla")??[]
  const [instance,target]=useState(selectedId)
  const item=targets.find(i=>i.id===instance)??targets.find(supportsCompanion)??targets[0]
  const eligible=supportsCompanion(item)
  const mode=companionMode(item,!!player,dashboard)
  const enabled=mode!=="off"
  const locker=useRead("locker",item?.id??"",{},eligible&&studio)
  const profile = player?.profile
  const account = profile?.id ?? ""
  const creators = panel === "creators"
  const [liveId, pickLive] = useState("")
  const custom = useRead("customCloaks", account, {}, !!player && panel !== "game")
  const catalog = useRead("liveCosmetics", "", {}, studio || creators || shopping || !!custom.data?.liveCape)
  const liveItems = studio || creators ? catalog.data?.items.filter(i => i.creator === creators) ?? [] : []
  const live = liveItems.find(i => i.id === liveId)
  const rewards = useRead("dailyPoints", account, {}, !!player && (shopping || creators || panel === "skins"))
  const offers = catalog.data?.outfits ?? bundledShop.items
  const focusId = shopPick || custom.data?.shopEquipped
  const featured = offers.find(entry=>entry.customId===focusId) ?? offers[0]!
  const outfit = shopping ? featured : undefined
  async function changeOutfit() {
    if (!player) return open("account")
    if (!custom.data?.shopOwned || !rewards.data || busy || dashboard?.job || custom.error || rewards.error) return
    const { customId, name, price } = featured
    const owned = custom.data.shopOwned.includes(customId)
    const equipped = custom.data.shopEquipped === customId
    wait(true)
    try {
      if (!owned && (rewards.data.points < price ||
          !await confirm("Spend " + price + " Morn coins to unlock " + name + " for " + player.profile.name + " on this device?"))) return
      const result = await run("equipCloak", account, owned
        ? { shop: equipped ? null : customId } : { purchase: customId, quoted: price })
      if (!result) return
      await Promise.all([custom.refetch(), rewards.refetch()])
      notify(name + (!owned ? " unlocked. Choose Equip to wear it." : equipped ? " removed." : " equipped for your next launch."))
    } finally { wait(false) }
  }
  const isEquipped = (entry:LiveItem) => (entry.model ? custom.data?.livePet : custom.data?.liveCape) === entry.id
  const liveEquipped = !!live && isEquipped(live)
  async function toggleLive() {
    if (!player) return open("account")
    if (!live || busy || dashboard?.job || !custom.data || custom.error) return
    const id = liveEquipped ? null : live.id
    wait(true)
    try {
      const changed = await run("equipCloak", account, live.model ? { pet: id } : { cloak: id })
      if (changed) {
        pickCustom(null)
        await custom.refetch()
        notify(live.name + (id ? " equipped." : " removed."))
      }
    } finally { wait(false) }
  }
  const imported = custom.data?.items.length ?? 0
  const [customPick,pickCustom]=useState<string | null>(null)
  const [cloakName,setCloakName]=useState("")
  const customId=customPick??custom.data?.equipped??""
  const customCape=custom.data?.items.find(c=>c.id===customId)
  async function unlockCape() {
    const offer = rewards.data
    if (!offer || offer.owned || offer.points < offer.cost || busy) return
    if (!await confirm("Spend " + offer.cost + " coins to unlock the VidavAFK × Morn cape and black cat?")) return
    wait(true)
    try {
      const result = await run("unlockVidavCape", account)
      await Promise.all([rewards.refetch(), custom.refetch()])
      if (result?.owned) {
        pickCustom(null)
        notify("VidavAFK × Morn unlocked. Equip the cape, the cat or both.")
      }
    } finally { wait(false) }
  }
  async function toggleCat() {
    if (busy || !custom.data || !rewards.data?.owned) return
    const cat = !custom.data.catEquipped
    wait(true)
    try {
      if (await run("equipCloak", account, { cat })) {
        await custom.refetch()
        face({back:false})
        notify(cat ? "Black cat equipped." : "Black cat removed.")
      }
    } finally { wait(false) }
  }
  async function toggleCloak(id: string) {
    if (busy || dashboard?.job || !custom.data || custom.error) return
    const creator = id === rewards.data?.id
    if (creator && (!rewards.data?.owned || rewards.error)) return
    const wearing = creator ? custom.data.creatorEquipped : (custom.data.equipped ?? custom.data.liveCape) === id
    const cloak = wearing ? null : id
    wait(true)
    try {
      if (await run("equipCloak", account, { cloak })) {
        await custom.refetch()
        tryCape(null)
        pickCustom(creator ? null : cloak ?? "")
        notify(cloak ? "Cloak equipped." : "Cloak removed.")
      }
    } finally { wait(false) }
  }
  const raw=locker.data??emptyFit
  const owner=ownsBanner(account)
  const fit=useMemo(()=>({...raw,gear:raw.gear.filter(n=>ownsItem(n,owner))}),[raw,owner])
  const [chosen,tryItem]=useState(-1)
  function inspect(n:number){
    pickLive("")
    tryItem(n)
    face({back:closet[n]?.slot==="back"})
  }
  const blocked=!!dashboard?.job||!eligible||!locker.data||locker.isFetching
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
  const [adding, add] = useState(false)
  const [filter, search] = useState("")
  const [id, select] = useState("")
  const [previewCape, tryCape] = useState<CapePreview | null>(null)
  const [turn, face] = useState({ back: false })
  const rewardProfile = useUi(s => s.rewardProfile)
  useEffect(() => {
    if (!rewardProfile) return
    useUi.setState({ rewardProfile: null })
    if (rewardProfile === account) {
      tryCape(null)
      show("creators")
      tryItem(-1)
      pickLive("")
      face({ back: true })
    }
  }, [account, rewardProfile])
  const [busy, wait] = useState(false)
  const extras = {
    items:liveItems, selected:liveId, equipped:isEquipped, signedIn:!!player,
    disabled:busy || !!dashboard?.job || !!custom.error || !custom.data,
    pick(entry:LiveItem|null) {
      tryItem(-1)
      pickLive(entry?.id ?? "")
      face({back:entry ? !entry.model : creators})
    },
    toggle:()=>void toggleLive(),
  }
  const worn = profile?.skins.find(s => s.active)
  const capes = profile?.capes ?? []
  const equipped = capes.find(c => c.active)?.id ?? ""
  const local = localCapes(custom.data, rewards.data, creatorCape, catalog.data?.items)
  const officialPick = previewCape?.source === "minecraft" ? previewCape.id : undefined
  const previewOfficial = officialPick === "" || capes.some(c => c.id === officialPick)
  const capeId = previewOfficial ? officialPick : equipped
  const localCape = panel === "skins" && !previewOfficial
    ? local.items.find(c => c.id === previewCape?.id) ?? local.worn : undefined
  const cape = localCape ? undefined : capes.find(c => c.id === capeId)
  const previewCreator = !!localCape && localCape.id === rewards.data?.id
  const wearingName = local.worn?.name ?? (capes.find(c => c.active)?.alias || (equipped ? "Cape" : "No cape"))
  const selected = saved.data?.find(s => s.id === id) ?? (!profile ? saved.data?.[0] : undefined)
  const current = useRead("skinTexture", account,
    { kind: "skin", texture: worn?.id ?? "", revision: worn?.url ?? "" }, !!profile && !selected)
  const cloth = useRead("skinTexture", account,
    { kind: "cape", texture: cape?.id ?? "", revision: cape?.url ?? "" }, !!cape)
  const skin = selected ?? (profile ? current.data : undefined)
  const image = skin?.image
  const wornGear=useMemo(()=>displayedGear(fit,owner),[fit,owner])
  const gear=useMemo(()=>panel==="shop"||panel==="skins"||panel==="cloaks"||panel==="creators"?[]:chosen<0||wornGear.includes(chosen)?wornGear:chooseItem(wornGear,chosen),[panel,wornGear,chosen])
  const variant = skin?.variant ?? "classic"
  const capeImage = shopping || creators || previewCreator ? null : panel==="cloaks" ? customCape?.image??null
    : localCape?.image ?? (cape ? cloth.data?.image ?? null : null)
  const clothes = useMemo<ModelClothes | null>(() => image ? {
    image, variant, outfit, gear: live && !live.model ? gear.filter(i=>closet[i]?.slot!=="back") : gear,
    cat: live ? !!live.model : creators && !turn.back, petModel: live?.model ?? null,
    cape: live ? live.model ? null : live.image : capeImage,
    creatorPrint: (creators && !live) || previewCreator ? creatorPrint : undefined,
  } : null, [image, variant, outfit, gear, capeImage, creators, previewCreator, live, turn.back])
  const preview = shopping || !!live || chosen>=0 || !!selected || capeId !== equipped ||
    (panel === "skins" && localCape?.id !== local.worn?.id) || panel==="cloaks" || creators
  const matches = saved.data?.filter(s => (s.name + " " + s.tags).toLowerCase().includes(filter.trim().toLowerCase()))
  function choose(next: string) { pickLive(""); show("skins"); tryItem(-1); select(next); face({ back: false }) }
  function reset() { choose(""); tryCape(null) }
  async function equip(kind: "skin" | "cape") {
    if (!profile) return open("account")
    if (kind === "cape" && (!previewOfficial || localCape)) return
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
      <h1 className="grow">{panel==="skins"?"Skins":"Locker"}</h1>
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
          <button aria-pressed={panel==="cosmetics"} onClick={() => switchPanel("cosmetics")}>Cloaks &amp; pets</button>
          <button aria-pressed={panel==="cloaks"} onClick={() => switchPanel("cloaks")}>My cloaks</button>
          <button aria-pressed={shopping} onClick={() => switchPanel("shop")}>Coin shop</button>
          <button aria-pressed={creators} onClick={() => switchPanel("creators")}>Creator capes</button>
          <button aria-pressed={panel==="game"} onClick={() => switchPanel("game")}>In game</button>
        </div>
        {(studio||panel==="game")&&item&&<select aria-label="Locker instance" value={item.id}
          onChange={e=>{target(e.target.value);inspect(-1)}} disabled={busy}>
          {targets.map(i=><option key={i.id} value={i.id}>{i.name} · {i.loader} {i.version}</option>)}
        </select>}
        {studio&&eligible&&locker.error&&<Status query={locker}/>}
        {(studio || creators) && <>
          {creators && <LiveShelf {...extras} equipped={liveEquipped}/>}
          {catalog.data?.offline && <small>The Locker couldn’t refresh. Any saved items are still available.</small>}
          {studio && player && liveItems.length > 0 && <Status query={custom}/>}
        </>}
        {shopping ? <>
          <CoinShop offers={offers} signedIn={!!player} points={rewards.data?.points} collection={custom.data}
            selected={featured} disabled={busy || !!dashboard?.job || !!custom.error || !!rewards.error}
            select={set=>{pickShop(set.customId);face({back:set.back})}} apply={()=>void changeOutfit()}/>
          {player && <><Status query={rewards}/><Status query={custom}/></>}
        </> : creators ? <>
          <CreatorCapes signedIn={!!player} rewards={rewards.data}
            equipped={!!custom.data?.creatorEquipped} catEquipped={!!custom.data?.catEquipped}
            toggleCat={() => { pickLive(""); void toggleCat() }} preview={back => { pickLive(""); face({back}) }}
            disabled={busy || !!dashboard?.job || !!rewards.error || !!custom.error || !custom.data}
            signIn={() => open("account")} unlock={() => void unlockCape()}
            toggle={() => { pickLive(""); if (rewards.data) void toggleCloak(rewards.data.id) }}/>
          {player && <><Status query={rewards}/><Status query={custom}/></>}
          {dashboard?.job && <small>Finish the current job or close Minecraft before changing your cape.</small>}
        </> : panel==="cloaks"?<section className="box stack">
          <div className="row"><h3 className="grow">My custom cloaks</h3><small>{imported} / 16 imports</small></div>
          {!player?<button className="primary" onClick={()=>open("account")}>Sign in to import cloaks</button>:<>
            <p>Import a Cape Studio .morncloak file, an 80×128 or 160×256 print, or a 352×272 cape PNG. Your designs belong to this Minecraft profile.</p>
            <label>Cloak name (optional)<input value={cloakName} maxLength={48} onChange={e=>setCloakName(e.target.value)} placeholder="Use name from file"/></label>
            <button className="primary" disabled={busy||!!dashboard?.job||imported>=16} onClick={async()=>{
              wait(true)
              try { const result=await run("importCloak",account,{name:cloakName}); if(result){await custom.refetch();pickCustom(result.items.at(-1)?.id??"");setCloakName("");face({back:true})} } finally {wait(false)}
            }}><Plus size={16}/>Import cloak</button>
            <Status query={custom}/>
            <div className="locker-tiles">{custom.data?.items.map(c=><button key={c.id} aria-pressed={customId===c.id} onClick={()=>{pickCustom(c.id);face({back:true})}}>
              <img className="locker-thumb" src={c.image} alt="" style={{objectFit:"contain",imageRendering:"pixelated"}}/><span>{c.name}</span>
              {custom.data?.equipped===c.id&&<i aria-label="Equipped"><Check size={12}/></i>}
            </button>)}</div>
            {customCape&&<div className="row wrap">
              <button className="primary grow" disabled={busy||!!dashboard?.job}
                onClick={()=>void toggleCloak(customCape.id)}>{custom.data?.equipped===customCape.id?"Unequip":"Equip cloak"}</button>
              <button className="soft danger" disabled={busy||!!dashboard?.job} onClick={async()=>{
                if(!await confirm("Delete "+customCape.name+" from your cloak collection?"))return
                wait(true);try{if(await run("deleteCloak",account,{cloak:customCape.id})){await custom.refetch();pickCustom(null)}}finally{wait(false)}
              }}>Delete</button>
            </div>}
            <small>Works in supported Fabric versions with Morn Companion. Your imported cloaks also appear in Minecraft’s Morn Locker → Cloaks. Stored privately on this device; other players do not see them.</small>
          </>}
        </section>:panel==="game"?<GameAppearance key={item?.id} instance={item?.id} name={item?.name} enabled={enabled} automatic={mode==="automatic"} eligible={eligible}/> : studio ?
          <Cosmetics key={item?.id} extras={extras} owner={owner} fit={{...fit,gear:wornGear}} chosen={chosen} choose={inspect}
           save={()=>void save(equipItem(fit,chosen,owner))} blocked={busy||blocked} enabled={enabled&&eligible}/> : <>
        {profile && <section className="box stack">
          <div className="row"><h3 className="grow">Now wearing</h3>
            {preview && <button className="back" onClick={reset}>Reset preview</button>}
          </div>
          <button className="skin-row" aria-pressed={!preview} onClick={reset}>
            <SkinFace image={current.data?.image}/><span><b className="player-badge">{profile.name}</b>
              <small>{(worn?.variant ?? current.data?.variant ?? "classic").toLowerCase() === "slim" ? "Slim" : "Classic"} · {wearingName}{owner && " · Owner"}</small>
            </span>{!preview && <Check size={16}/>}
          </button>
          {!selected && <Status query={current}/>}
        </section>}
        {profile && <section className="box stack">
          <div className="row"><h3 className="grow">Capes</h3><small>{capes.length + local.items.length} owned</small></div>
          {local.items.length > 0 && <small>Minecraft</small>}
          {capes.length || local.items.length ? <div className="row wrap" role="group" aria-label="Minecraft capes">
            {[{id:"",alias:"No cape"}, ...capes].map((item, index) =>
              <button key={item.id} className="soft cape-option" aria-pressed={!localCape && item.id === capeId}
                onClick={() => { tryCape({ source: "minecraft", id: item.id }); face({ back: true }) }}>
                {item.id === equipped ? <Check aria-label="Equipped"/> : !item.id && <X/>}
                {item.alias || "Cape " + index}
              </button>)}
          </div> : !custom.isLoading && !rewards.isLoading && !custom.error && !rewards.error && <p>This profile has no capes.</p>}
          {cape && <Status query={cloth}/>}
          {previewOfficial && capeId !== equipped && <button disabled={busy || !!cape && !capeImage} className="primary"
            onClick={() => void equip("cape")}>{cape ? "Equip cape" : "Remove cape"}</button>}
          {local.items.length > 0 && <>
            <small>Morn Companion</small>
            <div className="row wrap morn-capes" role="group" aria-label="Morn capes">
              {local.items.map(c => <button key={c.id} className="soft cape-option"
                aria-pressed={localCape?.id === c.id}
                onClick={() => { tryCape({ source: "morn", id: c.id }); face({ back: true }) }}>
                <img src={c.image} alt="" width="15" height="24"/>
                <span>{c.name}</span>
                {local.worn?.id === c.id && <Check aria-label="Equipped"/>}
              </button>)}
            </div>
            {localCape && <button className={localCape.id === local.worn?.id ? "soft" : "primary"}
              disabled={busy || !!dashboard?.job || !custom.data || !!custom.error || (previewCreator && !!rewards.error)}
              onClick={() => void toggleCloak(localCape.id)}>
              {localCape.id === local.worn?.id ? "Remove Morn cape" : "Equip Morn cape"}
            </button>}
            <small>Imports stay private. Other Morn players can see public capes on compatible servers. Your Minecraft cape stays unchanged.</small>
            {dashboard?.job && <small>Finish the current job or close Minecraft to change your Morn cape.</small>}
          </>}
          <Status query={custom}/>
          <Status query={rewards}/>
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
              <SkinFace image={item.image}/><span><b>{item.name}</b>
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
