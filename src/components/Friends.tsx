import { useEffect, useRef, useState } from "react"
import { Send, UserPlus, Users, X } from "lucide-react"
import { useAccounts } from "../lib/auth"
import { useUi } from "../lib/store"
import { CopyText } from "./Shared"

type Friend = { id: string; name: string }
type Message = { mine: boolean; text: string; time: number }
type Session = {
  state: "Offline" | "Making code" | "Waiting for reply" | "Connecting" | "Online" | "Disconnected"
  messages: Message[]
  unread: number
  code: string
  error: string
}
type Link = { pc: RTCPeerConnection; channel?: RTCDataChannel; ticket: string; timer?: number }
const offline: Session = { state: "Offline", messages: [], unread: 0, code: "", error: "" }
const prefix = "morn-chat-v1."
const valid = (s: string) => s.trim().length > 0 && s.length <= 2000

export function readInvite(raw: string) {
  const invalid = Error("Invalid or expired Morn code. Ask for a fresh one.")
  const code = raw.trim()
  if (!code.startsWith(prefix) || code.length > 32768) throw invalid
  let data: unknown
  try { data = JSON.parse(atob(code.slice(prefix.length))) } catch { throw invalid }
  if (!data || typeof data !== "object") throw invalid
  const { ticket, type, sdp, expires } = data as Record<string, unknown>
  if (typeof ticket !== "string" || !/^[a-f0-9-]{36}$/i.test(ticket) ||
      typeof expires !== "number" || !Number.isFinite(expires) || expires < Date.now() || expires > Date.now() + 660000 ||
      (type !== "offer" && type !== "answer") || typeof sdp !== "string" ||
      !sdp.startsWith("v=0") || !/^a=fingerprint:sha-256 /mi.test(sdp) ||
      sdp.match(/^m=/gmi)?.length !== 1 || !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\s/im.test(sdp)) throw invalid
  return { ticket, type: type as "answer" | "offer", sdp }
}

async function localCode(link: Link, invite: boolean) {
  const { pc, ticket } = link
  await pc.setLocalDescription(invite ? await pc.createOffer() : await pc.createAnswer())
  if (pc.iceGatheringState !== "complete") await new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timeout)
      pc.removeEventListener("icegatheringstatechange", change)
      resolve()
    }
    const change = () => { if (pc.iceGatheringState === "complete") finish() }
    const timeout = window.setTimeout(finish, 7000)
    pc.addEventListener("icegatheringstatechange", change)
    change()
  })
  const description = pc.localDescription
  if (!description?.sdp.includes("a=candidate:")) throw Error("No network route found. Check your connection.")
  return prefix + btoa(JSON.stringify({ ticket, type: description.type, sdp: description.sdp, expires: Date.now() + 600000 }))
}

function close(link?: Link) {
  if (!link) return
  clearTimeout(link.timer)
  link.channel?.close()
  link.pc.close()
}

function stored(key: string): Friend[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]")
    if (Array.isArray(data)) return data.filter(f => f && typeof f.name === "string" && typeof f.id === "string" && /^[a-f0-9-]{36}$/i.test(f.id))
  } catch { return [] }
  return []
}

export function Friends() {
  const account = useAccounts().data?.accounts.find(p => p.active && p.signedIn)?.profile.id
  return <Contacts key={account ?? "device"} storageKey={"morn.friends." + (account ?? "device")} />
}

function Contacts({ storageKey }: { storageKey: string }) {
  const [friends, set] = useState(() => stored(storageKey))
  const [selected, choose] = useState(friends[0]?.id ?? "")
  const [name, rename] = useState("")
  const [sessions, update] = useState<Record<string, Session>>({})
  const links = useRef(new Map<string, Link>())
  const active = useUi(s => s.page === "Friends")
  const friend = friends.find(f => f.id === selected)
  const view = sessions[selected] ?? offline
  const [internet, useInternet] = useState(false)
  const [input, enter] = useState("")
  const [draft, write] = useState("")
  const list = useRef<HTMLDivElement>(null)
  const visible = useRef("")
  visible.current = active ? selected : ""
  useEffect(() => {
    const all = links.current
    return () => { const peers = Array.from(all.values()); all.clear(); peers.forEach(close) }
  }, [])
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    if (active && view.unread) patch(selected, { unread: 0 })
  }, [active, selected, view.messages, view.unread])
  function save(next: Friend[]) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)) }
    catch { useUi.getState().notify("Could not save the friends list on this device.") }
    set(next)
  }
  function select(id: string) { choose(id); enter(""); write("") }
  function patch(id: string, values: Partial<Session>) {
    update(old => ({ ...old, [id]: { ...(old[id] ?? offline), ...values } }))
  }
  function message(id: string, mine: boolean, text: string) {
    const read = mine || visible.current === id
    const time = Date.now()
    update(old => {
      const session = old[id] ?? offline
      return { ...old, [id]: { ...session, unread: read ? 0 : session.unread + 1,
        messages: session.messages.slice(-199).concat({ mine, text, time }) } }
    })
    if (!read) useUi.getState().notify("New message in Friends.")
  }
  function stop(id: string, error = "") {
    const link = links.current.get(id)
    links.current.delete(id)
    close(link)
    patch(id, { state: "Disconnected", code: "", error })
  }
  function attach(id: string, link: Link, channel: RTCDataChannel) {
    if (link.channel || channel.label !== "morn-chat" || links.current.get(id) !== link) { channel.close(); return }
    link.channel = channel
    const current = () => links.current.get(id) === link
    channel.onopen = () => {
      if (current()) {
        clearTimeout(link.timer)
        patch(id, { state: "Online", code: "", error: "" })
      }
    }
    channel.onmessage = ({ data }) => {
      if (current() && typeof data === "string" && valid(data)) message(id, false, data)
    }
    channel.onclose = () => { if (current()) stop(id) }
    channel.onerror = () => { if (current()) stop(id, "Chat interrupted. Exchange new codes.") }
  }
  async function connect(mode: "create" | "join" | "finish") {
    const id = selected
    let link = links.current.get(id)
    try {
      const incoming = mode === "create" ? undefined : readInvite(input)
      if (mode === "finish") {
        if (!link || incoming?.type !== "answer" || link.ticket !== incoming.ticket) {
          patch(id, { error: "Paste the reply for this invitation." }); return
        }
        patch(id, { state: "Connecting", error: "", code: "" })
        await link.pc.setRemoteDescription({ type: "answer", sdp: incoming.sdp })
        if (visible.current === id) enter("")
        return
      }
      if (incoming && incoming.type !== "offer") throw Error("Ask your friend to send an invite, not a reply.")
      if (typeof RTCPeerConnection === "undefined") throw Error("This desktop WebView does not support direct chat.")
      if (link) return
      const pc = new RTCPeerConnection({ iceServers: internet ? [{ urls: "stun:stun.l.google.com:19302" }] : [] })
      const peer: Link = { pc, ticket: incoming?.ticket ?? crypto.randomUUID() }
      link = peer
      links.current.set(id, peer)
      const current = () => links.current.get(id) === peer
      patch(id, { state: "Making code", error: "", code: "" })
      peer.timer = window.setTimeout(() => { if (current()) stop(id, "Invitation expired. Try again.") }, 600000)
      pc.onconnectionstatechange = () => {
        if (current() && ["failed","closed"].includes(pc.connectionState))
          stop(id, "Connection failed. Try the same network or enable Internet on both devices.")
      }
      if (incoming) {
        pc.ondatachannel = event => attach(id, peer, event.channel)
        await pc.setRemoteDescription({ type: "offer", sdp: incoming.sdp })
      } else attach(id, peer, pc.createDataChannel("morn-chat"))
      const code = await localCode(peer, !incoming)
      if (current() && peer.channel?.readyState !== "open")
        patch(id, { code, state: incoming ? "Connecting" : "Waiting for reply" })
      if (visible.current === id) enter("")
    } catch (e) {
      const reason = e instanceof Error && !(e instanceof DOMException) ? e.message : "Could not connect. Ask for a new invite."
      if (mode === "finish" && link?.pc.signalingState === "have-local-offer") patch(id, { error: reason, state: "Waiting for reply", code: view.code })
      else if (links.current.get(id) === link) stop(id, reason)
    }
  }
  function send() {
    const channel = links.current.get(selected)?.channel
    if (!valid(draft) || channel?.readyState !== "open") return
    if (channel.bufferedAmount > 65536) return patch(selected, { error: "Waiting for the network. Try sending again." })
    try { channel.send(draft.trim()); message(selected, true, draft.trim()); write(""); patch(selected, { error: "" }) }
    catch { stop(selected, "Message not sent. Reconnect to try again.") }
  }
  const offlineNow = ["Offline", "Disconnected"].includes(view.state)
  return <main hidden={!active} aria-label="Friends"><div className="surface page">
    <h1>Friends</h1>
    <div className="friends-layout">
      <section className="box stack">
        <h3>Add a friend</h3>
        <form className="row" onSubmit={e => {
          e.preventDefault()
          const next = name.trim()
          if (!next) return
          const old = friends.find(f => f.name.toLowerCase() === next.toLowerCase())
          const id = old?.id ?? crypto.randomUUID()
          if (!old) save(friends.concat({ id, name: next }))
          select(id); rename("")
        }}>
          <input className="grow" aria-label="Friend nickname" placeholder="Friend nickname" value={name}
            maxLength={32} onChange={e => rename(e.target.value)}/>
          <button className="primary" aria-label="Add friend" disabled={!name.trim()}><UserPlus/></button>
        </form>
        {friends.map(f => <button className="skin-row" key={f.id} onClick={() => select(f.id)} aria-pressed={selected === f.id}>
          <Users size={15}/><span><b className="player-badge">{f.name}</b><small>{sessions[f.id]?.state ?? "Offline"}</small></span>
          {!!sessions[f.id]?.unread && <b>{sessions[f.id]?.unread}</b>}
        </button>)}
      </section>
      <section className="box stack">
        {!friend ? <><h2>Direct messages</h2><p>Save a friend’s nickname, then exchange an invite and reply through a private channel you both trust. Both players need to keep Morn open.</p></> : <>
          <div className="row wrap"><h2 className="grow truncate player-badge">{friend.name}</h2>
            {!offlineNow && <button className="soft" onClick={() => stop(selected)}>Disconnect</button>}
            <button className="tool" title="Remove friend" aria-label="Remove friend" onClick={async () => {
              if (!await confirm("Disconnect and remove " + friend.name + " and this chat?")) return
              stop(selected)
              patch(selected, offline)
              const next = friends.filter(f => f.id !== selected)
              save(next); select(next[0]?.id ?? "")
            }}><X/></button>
          </div>
          <small role="status">{view.state} · Chats clear when you exit Morn or change profiles.</small>
          {view.error && <p className="warning" role="alert">{view.error}</p>}
          {offlineNow && <>
            <p>Exchange codes privately. The nickname is local and unverified. The other person may see your network address.</p>
            <label className="check"><input type="checkbox" checked={internet} onChange={e => useInternet(e.target.checked)}/>Internet connection</label>
            <small>{internet ? "Uses Google STUN to find a direct route. Some networks block this." : "Same network only. No chat server."}</small>
            <button className="primary" onClick={() => void connect("create")}>Create invite</button>
          </>}
          {view.code && <><p>{view.state === "Waiting for reply" ? "Send this invite and wait for a reply." : "Send this reply back to connect."} Codes expire after 10 minutes.</p>
            <CopyText value={view.code}/><textarea readOnly aria-label="Your connection code" rows={2} value={view.code} onFocus={e => e.target.select()}/></>}
          {(offlineNow || view.state === "Waiting for reply") && <>
            <textarea aria-label="Friend code" maxLength={32768} rows={3} value={input} onChange={e => enter(e.target.value)}
              placeholder={offlineNow ? "Or paste a friend’s invite" : "Paste their reply"}/>
            <button className="soft" disabled={!input.trim()} onClick={() => void connect(offlineNow ? "join" : "finish")}>
              {offlineNow ? "Accept invite and make reply" : "Connect"}</button>
          </>}
          {(view.messages.length > 0 || view.state === "Online") && <div className="messages" ref={list} role="log">
            {view.messages.map((m,n) => <div key={n} data-mine={m.mine}><small>{m.mine ? "You" : <span className="player-badge">{friend.name}</span>} · {new Date(m.time).toLocaleTimeString()}</small>{m.text}</div>)}
          </div>}
          {view.state === "Online" && <form className="row" onSubmit={e => { e.preventDefault(); send() }}>
            <input className="grow" maxLength={2000} value={draft} onChange={e => write(e.target.value)}
              placeholder={"Message " + friend.name} aria-label="Message"/>
            <button className="primary" disabled={!valid(draft)}><Send/>Send</button>
          </form>}
        </>}
      </section>
    </div>
  </div></main>
}
