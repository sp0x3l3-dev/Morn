import { useCallback, useEffect, useRef, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { Disc3, Music2, Play, Plus, SkipBack, SkipForward, X } from "lucide-react"
import { useUi } from "../lib/store"

type Song = { id: string; name: string; artist: string }
type State = { configured: boolean; connected: boolean; custom: boolean; redirectUri: string }
type Commands = { developerDashboard: null; configure: null; browserLogin: null; connect: null; disconnect: null; status: State; search: Song[]; open: null; play: null; pause: null }
function spotify<K extends keyof Commands>(action: K, value = "") {
  return invoke<Commands[K]>("spotify", { action, value })
}

export function spotifyTrack(input: string) {
  return input.trim().match(/^(?:spotify:track:|https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/)([A-Za-z0-9]{22})\/?(?:[?#].*)?$/)?.[1]
}

function Spotify({ stopLocal, register }: { stopLocal: () => void; register: (fn: () => void) => void }) {
  const [state, update] = useState<State>({ configured: false, connected: false, custom: false, redirectUri: "http://127.0.0.1:43821/callback" })
  const [clientId, setClientId] = useState("")
  const [setup, showSetup] = useState(false)
  const [loaded, markLoaded] = useState(false)
  const [value, type] = useState("")
  const [busy, wait] = useState(false)
  const [songs, set] = useState<Song[]>()
  const [track, embed] = useState("")
  const [notice, tell] = useState("")
  const id = spotifyTrack(value)
  useEffect(() => {
    void spotify("status").then(next => { update(next); markLoaded(true) }).catch(() => tell("Spotify controls require the desktop launcher."))
    register(() => embed(""))
  }, [register])
  async function perform(work: () => Promise<void>) {
    wait(true); tell("")
    try { await work() }
    catch (e) { tell(String(e)); void spotify("status").then(update).catch(() => undefined) }
    finally { wait(false) }
  }
  async function play(target: string) {
    stopLocal()
    if (state.connected) {
      embed("")
      await spotify("play", target)
      tell("Playing on your active Spotify device.")
    } else embed(target)
  }
  async function submit() {
    set(undefined)
    if (id) return play(id)
    if (/^([a-z]+:|www\.)/i.test(value.trim())) throw Error("Paste an open.spotify.com track link or search by song name.")
    if (state.connected) set(await spotify("search", value.trim()))
    else await spotify("open", value.trim())
  }
  return <section className="box stack">
    <div className="row"><Disc3 size={20}/><h2 className="grow">Spotify</h2>
      {state.connected && <small role="status">Connected</small>}
      {state.connected && <button className="soft" disabled={busy} onClick={() => void perform(async () => {
        await spotify("disconnect"); update(await spotify("status")); set(undefined)
      })}>Disconnect</button>}</div>
    <form className="row wrap" onSubmit={e => { e.preventDefault(); void perform(submit) }}>
      <input className="grow" type="search" aria-label="Spotify song, artist or track link" maxLength={240}
        value={value} onChange={e => type(e.target.value)} placeholder="Song, artist or Spotify track link"/>
      <button className="primary" disabled={busy || !value.trim()}>{id ? "Play track" : state.connected ? "Search" : "Search on Spotify"}</button>
      {state.connected && <button type="button" className="soft" disabled={busy} onClick={() => void perform(async () => {
        await spotify("pause"); tell("Spotify paused.")
      })}>Pause Spotify</button>}
    </form>
    {notice && <p role="status">{notice}</p>}
    {songs?.map(song => <button key={song.id} className="soft row" disabled={busy}
      onClick={() => void perform(() => play(song.id))}><Play size={16}/>
      <span className="grow text-left">{song.name}<small>{song.artist}</small></span></button>)}
    {songs?.length === 0 && <p>No songs found.</p>}
    {track && <>
      <iframe src={"https://open.spotify.com/embed/track/" + track} title="Spotify track player"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups" allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        width="100%" height="152" className="rounded-xl" />
      <div className="row wrap">
        <button className="soft" onClick={() => void perform(async () => { await spotify("open", "track:" + track) })}>Open in Spotify</button>
        <button className="soft" onClick={() => embed("")}>Close player</button>
      </div>
    </>}
    {loaded && !state.connected && <>
      {state.configured ? <>
        <button className="primary" disabled={busy} onClick={() => void perform(async () => {
          tell("Approve access in your browser, then return to Morn.")
          await spotify("connect")
          embed("")
          const next = await spotify("status")
          update(next)
          if (next.connected) tell("Spotify connected. You can now search and control playback from Morn.")
        })}>{busy ? "Waiting for Spotify…" : "Connect Spotify account"}</button>
        <small>Approve access on Spotify’s website. Playback controls require Premium and an active Spotify device.</small>
      </> : <>
        <p>Spotify account connection needs an approved Spotify developer app before it can work in Morn.</p>
        <button className="primary" disabled={busy} onClick={() => showSetup(v => !v)}>{setup ? "Hide Spotify setup" : "Set up Spotify connection"}</button>
      </>}
      <button className="soft" disabled={busy} onClick={() => void perform(async () => {
        await spotify("browserLogin")
        tell("Opened the Spotify website. This does not connect your account to Morn.")
      })}>Open Spotify website</button>
    </>}
    {loaded && (!state.configured && setup || state.custom) && <div className="box stack">
      <h3>Personal Spotify developer setup</h3>
      <p>For your own non-commercial Spotify API testing. Create an app in your Spotify Developer Dashboard, select Web API, and register this exact redirect URI:</p>
      <code className="select-text break-all">{state.redirectUri}</code>
      <button className="soft" disabled={busy} onClick={() => void perform(() => spotify("developerDashboard").then(() => undefined))}>Open Spotify Developer Dashboard</button>
      {state.configured && state.custom ? <>
        <small>Personal Client ID saved on this device.</small>
        <button className="soft" disabled={busy} onClick={() => void perform(async () => {
          await spotify("configure", "")
          update(await spotify("status")); set(undefined); setClientId(""); showSetup(true)
        })}>Remove personal Client ID</button>
      </> : <form className="stack" onSubmit={e => { e.preventDefault(); void perform(async () => {
        await spotify("configure", clientId.trim())
        update(await spotify("status")); setClientId(""); showSetup(false)
        tell("Client ID saved. Select Connect Spotify account to authorize Morn.")
      }) }}>
        <label>Public Client ID<input value={clientId} onChange={e => setClientId(e.target.value)} maxLength={32} placeholder="32-character Client ID" autoComplete="off" /></label>
        <button className="primary" disabled={busy || !/^[a-f0-9]{32}$/i.test(clientId.trim())}>Save Client ID</button>
      </form>}
      <small>Never enter your Spotify password or client secret here. Spotify controls who can use a developer app; public distribution requires Spotify approval.</small>
    </div>}
  </section>
}

export function Music() {
  const visible = useUi(s => s.page === "Music")
  const audio = useRef<HTMLAudioElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [files, set] = useState<File[]>([])
  const [index, select] = useState(-1)
  const [error, warn] = useState("")
  const [playing, mark] = useState(false)
  const stopEmbed = useRef<() => void>(() => {})
  const registerStop = useCallback((fn: () => void) => { stopEmbed.current = fn }, [])
  const current = files[index]
  useEffect(() => {
    const node = audio.current
    if (!node || !current) return
    warn("")
    const src = URL.createObjectURL(current)
    node.src = src
    void node.play().catch(() => { if (node.src === src) warn("Press play or choose a supported audio file.") })
    return () => { node.pause(); node.removeAttribute("src"); node.load(); URL.revokeObjectURL(src) }
  }, [current])
  function pick(i: number) {
    if (index === i) {
      if (audio.current) audio.current.currentTime = 0
      void audio.current?.play().catch(() => warn("Could not play that track."))
    } else select(i)
  }
  return <main hidden={!visible} aria-label="Music player"><div className="surface page">
    <div className="row">
      <h1 className="grow">Music</h1>
      <input type="file" ref={picker} style={{ display: "none" }} hidden multiple accept="audio/*" onChange={e => {
        const chosen = Array.from(e.target.files ?? [])
        if (!chosen.length) return
        set(old => old.concat(chosen))
        if (!current) select(0)
        e.target.value = ""
      }}/>
      <button className="primary" onClick={() => picker.current?.click()}><Plus/>Add music files</button>
    </div>
    <section className="box stack music-deck">
      <div className="row">
        <Music2 size={21}/><div className="grow"><small>{playing ? "Now playing" : "On this PC"}</small>
          <h2 className="truncate">{current?.name ?? "Choose music from your device"}</h2></div>
        <button className="tool" aria-label="Previous song" disabled={index <= 0} onClick={() => pick(index-1)}><SkipBack/></button>
        <button className="tool" aria-label="Next song" disabled={!current || index+1 >= files.length}
          onClick={() => pick(index+1)}><SkipForward/></button>
      </div>
      <audio controls className="w-full" ref={audio} onPlay={() => { stopEmbed.current(); mark(true); warn("") }} onPause={() => mark(false)}
        onEnded={() => { if (files[index+1]) select(index+1) }} onError={() => { if (current) warn("This device could not decode that file.") }}/>
      {error && <p className="warning">{error}</p>}
      {!!files.length && <div className="skin-list">
        {files.map((file, i) => <div className="row" key={i}>
          <button className="skin-row grow" aria-pressed={index === i} onClick={() => pick(i)}><Play size={14}/>
            <span className="truncate">{file.name}</span></button>
          <button className="tool" aria-label={"Remove " + file.name} onClick={() => {
            set(files.filter((_, n) => n !== i))
            if (index > i || index === files.length - 1 && i === index) select(index-1)
            if (files.length === 1) warn("")
          }}><X/></button>
        </div>)}
      </div>}
    </section>
    <Spotify stopLocal={() => audio.current?.pause()} register={registerStop}/>
  </div></main>
}
