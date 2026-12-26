import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, ArrowRight, Box, Clock3, Compass, FolderOpen, Layers3, Pin, Play, Plus } from "lucide-react"
import { useArtwork, useDashboard, usePlay, useRead } from "../lib/engine"
import { greeting, type Instance } from "../lib/home"
import { useUi } from "../lib/store"
import { InstanceIcon } from "./InstanceIcon"
import { ActivitySummary } from "./Activity"
import { useAccounts } from "../lib/auth"
import { duration } from "../lib/activity"
import { ProjectIcon } from "./Discover"

function useGreeting() {
  const [text, set] = useState(() => greeting(new Date().getHours()))
  useEffect(() => {
    const update = () => set(greeting(new Date().getHours()))
    const timer = window.setInterval(update, 30_000)
    window.addEventListener("focus", update)
    return () => { clearInterval(timer); window.removeEventListener("focus", update) }
  }, [])
  return text
}

export function InstanceCard({ instance: item }: { instance: Instance }) {
  const go = useUi((s) => s.go)
  const play = usePlay()
  return (
    <article className="instance-card">
      <button className="instance-info" onClick={() => go("Detail", item)} title={item.name}>
        <InstanceIcon item={item} />
        <span className="min-w-0">
          <b className="block truncate">{item.name}</b>
          <small className="truncate">{item.loader} {item.version}</small>
        </span>
        {item.pinned && <Pin size={13} className="pin" aria-label="Pinned" />}
      </button>
      <button className="card-play" title={"Play " + item.name} aria-label={"Play " + item.name}
        onClick={() => play(item)}><Play size={15} fill="currentColor" /></button>
    </article>
  )
}

function Recommendations() {
  const { go } = useUi()
  const options = useRead("search", "", {
    query: "", kind: "modpack", version: "", loader: "", sort: "downloads", category: "", offset: 0,
  })
  return (
    <section className="shelf">
      <div className="section-line">
        <h2>Popular modpacks</h2>
        <button className="page-link" onClick={() => go("Discover", undefined, "modpack")}>Discover <ArrowRight /></button>
      </div>
      {options.isLoading && <div className="skeleton" aria-label="Loading modpacks" />}
      {options.isError && <div className="row box"><p className="grow">Couldn’t load Modrinth projects.</p>
        <button className="soft" onClick={() => void options.refetch()}>Retry</button></div>}
      {options.data && !options.data.hits.length && <p>No modpacks found.</p>}
      <div className="pack-grid">
        {options.data?.hits.slice(0, 4).map((hit) =>
          <button key={hit.project_id} className="pack-tile" onClick={() => go("Discover", undefined, "modpack", hit)}>
            <ProjectIcon hit={hit} />
            <span className="min-w-0"><b className="block truncate">{hit.title}</b>
              <small className="truncate">by {hit.author}</small></span>
          </button>)}
      </div>
    </section>
  )
}

export function Home() {
  const title = useGreeting()
  const sunset = useArtwork("sunset")
  const grove = useArtwork("grove")
  const { open, go } = useUi()
  const play = usePlay()
  const list = useDashboard().data?.instances ?? []
  const recent = [...list].sort((a, b) => b.lastPlayed - a.lastPlayed)
  const [focus, feature] = useState("")
  const index = Math.max(0, recent.findIndex(i => i.id === focus))
  const last = recent[index]
  const profile = useAccounts().data?.accounts.find(p => p.active && p.signedIn)?.profile
  const played = useRead("activity", "", {}).data?.sessions
    .reduce((total, s) => total + (s.instance === last?.id ? s.seconds : 0), 0)
  function move(offset: number) {
    feature(recent[(index + recent.length + offset) % recent.length]?.id ?? "")
  }
  return (
    <>
      <div className="section-line heading">
        <h1>{title}{profile && <>, <span className="player-badge">{profile.name}</span></>}</h1>
        <button className="soft" onClick={() => open("create")}><Plus />Create instance</button>
      </div>
      <section className="landscape" aria-labelledby="hero-title">
        {grove && <img alt="" className="panorama trees" src={grove} draggable={false} />}
        {sunset && <img alt="" className="panorama sunset" src={sunset} draggable={false} />}
        <div className="sun-flecks" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i}
          style={{ left: (35 + (i * 31 % 65)) + "%", bottom: (6 + i * 17 % 56) + "%", animationDelay: -i * .46 + "s" }}/>)}</div>
        <div className="hero-copy" key={last?.id} aria-live="polite">
          <span className="eyebrow">{last?.lastPlayed ? <><Clock3 />{index === 0 ? "Last played" : "Recently played"}</> : <><Box />Minecraft: Java Edition</>}</span>
          <h2 id="hero-title" title={last?.name}>{last?.name ?? "Welcome to Morn"}</h2>
          {last ? <p><Layers3 />{last.loader} {last.version}<i />{last.modCount} {last.modCount === 1 ? "mod" : "mods"}{!!played && <><i />{duration(played)} played</>}</p> :
            <p>Start fresh or import an existing instance.</p>}
          <div className="hero-controls">
            {last ? <>
              <button className="play" onClick={() => play(last)}><Play fill="currentColor" />Play</button>
              <button className="manage" onClick={() => go("Detail", last)}><FolderOpen />Manage</button>
            </> : <>
              <button className="play" onClick={() => open("create")}><Plus />Create instance</button>
              <button className="manage" onClick={() => open("import")}>Import</button>
            </>}
          </div>
        </div>
        {list.length > 1 && <div className="hero-switch">
          <button aria-label="Previous instance" onClick={() => move(-1)}><ChevronLeft/></button>
          <span>{index + 1} / {list.length}</span>
          <button aria-label="Next instance" onClick={() => move(1)}><ChevronRight/></button>
        </div>}
      </section>
      {!!list.length && <section className="shelf">
        <div className="section-line">
          <h2>Your instances</h2>
          <button className="page-link" onClick={() => go("Instances")}>View all <ArrowRight /></button>
        </div>
        <div className="instance-grid">{list.slice(0, 8).map((item) => <InstanceCard key={item.id} instance={item} />)}</div>
      </section>}
      <ActivitySummary />
      <Recommendations />
      <button className="explore-link" onClick={() => go("Discover")}><Compass size={17} />Browse mods, shaders and resource packs<ArrowRight size={16} /></button>
    </>
  )
}
