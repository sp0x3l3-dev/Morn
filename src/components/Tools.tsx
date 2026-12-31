import { CloudBackups } from "./CloudBackups"
import { Hosting } from "./Hosting"
import { useState, useEffect, useRef } from "react"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { Pause, Play, Star, X, Monitor, Box, Settings2, Info, Search, NotebookPen } from "lucide-react"
import { useUi } from "../lib/store"
import { useDashboard, useRead, usePlay, run, type Dashboard, type Config, type Finding } from "../lib/engine"
import type { Instance } from "../lib/home"
import { Dialog, Target, Status, stamp } from "./Shared"
import { Display } from "./Display"
import { progressView } from "../lib/progress"
import { showNotes } from "./Notes"
import { LauncherUpdate } from "./LauncherUpdate"

function Findings({ findings }: { findings: Finding[] }) {
  return <>{findings.map(h => <section className="box stack" key={h.title}>
    <b className="warning">{h.title}</b>
    <code className="select-text break-all text-xs">{h.line}</code>
    <p>{h.fix}</p>
  </section>)}</>
}

type Crash = { id: string; name: string; status: string; hints: Finding[] }

export function CrashAlert() {
  const [report, set] = useState<Crash>()
  const [expanded, show] = useState(false)
  const instance = useDashboard().data?.instances.find(i => i.id === report?.id)
  useEffect(() => {
    const sub = listen<Crash>("morn-crash", ({ payload }) => { set(payload); show(false) })
    return () => { void sub.then(off => off()).catch(() => undefined) }
  }, [])
  if (!report) return null
  return <Dialog title={report.name + " closed unexpectedly"} close={() => set(undefined)}>
    <p>Minecraft · {report.status}</p>
    {expanded && instance ? <Logs i={instance}/> : <>
      {report.hints.length ? <Findings findings={report.hints}/> :
        <p>No clear cause was found. Check the last error and any lines marked “Caused by” in this session’s log.</p>}
      {instance && <button className="primary" onClick={() => show(true)}>Inspect logs</button>}
    </>}
    <button className="soft" onClick={() => set(undefined)}>Dismiss</button>
  </Dialog>
}

export function Logs({ i }: { i: Instance }) {
  const q = useRead("logs", i.id, {})
  const [lines, write] = useState<string[]>([])
  const waiting = useRef<string[]>([])
  const box = useRef<HTMLDivElement>(null)
  const [text, search] = useState("")
  const [level, filter] = useState("")
  const [follow, auto] = useState(true)
  useEffect(() => {
    const subscription = listen<{ id: string; lines: string[] }>("morn-log", ({ payload }) => {
      if (payload.id !== i.id) return
      waiting.current.push(...payload.lines)
      if (waiting.current.length > 1000) waiting.current.splice(0, waiting.current.length - 1000)
    })
    const timer = setInterval(() => {
      const batch = waiting.current.splice(0)
      if (batch.length) write((old) => old.concat(batch).slice(-1000))
    }, 200)
    return () => {
      clearInterval(timer)
      void subscription.then((stop) => stop()).catch(() => undefined)
    }
  }, [i.id])
  useEffect(() => {
    if (q.data) write(q.data.log.split("\n").slice(-1000))
  }, [q.data])
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines, follow])
  return (
    <>
      <Status query={q} />
      <Findings findings={q.data?.hints ?? []}/>
      <div className="row">
        <input
          type="search"
          placeholder="Search logs"
          value={text}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Log level" value={level} onChange={(e) => filter(e.target.value)}>
          {["", "info", "warn", "error", "debug"].map((l) => (
            <option key={l} value={l}>
              {l || "All levels"}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={follow} onChange={(e) => auto(e.target.checked)} />
          Follow
        </label>
        <button className="soft" onClick={() => void q.refetch()}>
          Reload
        </button>
      </div>
      <div ref={box} className="console">
        {lines.map((line, n) => {
          const severity = line.match(/warn|error|fatal|info|debug/i)?.[0].toLowerCase() ?? "info"
          if ((level && level !== severity) || !line.toLowerCase().includes(text.toLowerCase())) return null
          return (
            <div key={n} data-level={severity}>
              {line}
            </div>
          )
        })}
        {!q.data?.log && lines.length < 2 && "Waiting for Minecraft."}
      </div>
      {q.data?.crash && (
        <details>
          <summary>Most recent crash report</summary>
          <div className="console">{q.data.crash}</div>
        </details>
      )}
    </>
  )
}
export function Progress({ mini = false }: { mini?: boolean }) {
  const { data } = useDashboard()
  const { go, notify } = useUi()
  if (!data?.job) return mini ? null : <p>No active downloads.</p>
  const [key, m] = data.job
  const control = (control: string) =>
    void invoke("control_job", { key, control }).catch((e) => notify(String(e)))
  const game = m.label === "Playing"
  const p = m.preparation
  const view = progressView(m)
  return (
    <div className={mini ? "surface progress-mini" : "box"}>
      <div className="row">
        <button className="grow text-left" onClick={() => go("Downloads")}>
          <b>{view.title}</b>
          {view.detail && <small>{view.detail}</small>}
        </button>
        {game && <button className="soft" onClick={() => void showNotes()} title="Game notes · Ctrl+Shift+N while playing on Windows"><NotebookPen/>Notes</button>}
        {!game && (m.total > 0 || m.paused) && (
          <button
            className="tool"
            title={m.paused ? "Resume" : "Pause"}
            onClick={() => control(m.paused ? "resume" : "pause")}
          >
            {m.paused ? <Play /> : <Pause />}
          </button>
        )}
        <button
          className="tool"
          title={game ? "Stop Minecraft" : "Cancel"}
          onClick={async () => {
            if (!game || (await confirm("Force close Minecraft? Unsaved world changes can be lost.")))
              control("cancel")
          }}
        >
          <X />
        </button>
      </div>
      {p && <progress aria-label="Game preparation" value={p.completed} max={p.total} />}
      {view.task && <small className="task-detail">{view.task}</small>}
      {!game && (!p || m.total > 0) && (
        <progress
          aria-label={m.transfer ? "Download bytes" : m.label}
          value={view.value}
          max={view.max}
        />
      )}
    </div>
  )
}
export function Downloads({ data }: { data: Dashboard }) {
  return (
    <>
      <h1>Downloads & activity</h1>
      <section className="box stack">
        <h3>Queue</h3>
        <Progress />
        {data.queue.map(([key, label]) => (
          <div className="box row" key={key}>
            {label} · Queued
          </div>
        ))}
      </section>
      <p>
        Pausing keeps your current downloads in memory. After a restart, Prepare reuses completed
        files. Changes to game files wait until Minecraft exits.
      </p>
      <h3>Recent activity</h3>
      {!data.history.length && <p>No recent activity.</p>}
      {data.history.map((entry, index) => (
        <div key={index} className="box compact row">
          <div className="grow">
            <b>{entry.label}</b>
            <small>{stamp(entry.time)}</small>
          </div>
          <span className={entry.result === "Complete" ? "success" : "danger"}>{entry.result}</span>
        </div>
      ))}
    </>
  )
}
function Server({ name, s }: { name: string; s: Config }) {
  const i = useUi((t) => t.selected)
  const play = usePlay()
  const [checked, check] = useState(false)
  const q = useRead("ping", "", { server: name }, checked)
  const favorite = s.servers.includes(name)
  return (
    <div className="box stack">
      <div className="row wrap">
        <button
          className="tool"
          title={favorite ? "Remove favorite" : "Favorite"}
          onClick={() =>
            void run(
              "settings",
              "",
              Object.assign({}, s, {
                servers: favorite ? s.servers.filter((n) => n !== name) : s.servers.concat(name),
              }),
            )
          }
        >
          <Star fill={favorite ? "currentColor" : "none"} />
        </button>
        <b className="grow">{name}</b>
        <button
          className="soft"
          onClick={() => {
            check(true)
            void q.refetch()
          }}
        >
          Ping
        </button>
        <button className="primary" disabled={!i.id} onClick={() => play(i, "server:" + name)}>
          Join
        </button>
      </div>
      <Status query={q} />
      {q.data && (
        <p>
          {q.data.motd} · {q.data.online}/{q.data.max} online · {q.data.ms} ms
        </p>
      )}
    </div>
  )
}
export function Servers({ s }: { s: Config }) {
  const [name, set] = useState("")
  return (
    <>
      <h1>Servers</h1>
      <Hosting />
      <h2>Join a server</h2>
      <section className="box pair">
        <label>
          Join with
          <Target />
        </label>
        <label>
          Server address
          <input
            placeholder="Hostname or hostname:port"
            value={name}
            onChange={(e) => set(e.target.value.trim())}
          />
        </label>
      </section>
      {name && !s.servers.includes(name) && <Server name={name} s={s} />}
      <h3>Favorites</h3>
      {!s.servers.length && <p>Enter an address and click the star to save it.</p>}
      {s.servers.map((n) => (
        <Server key={n} name={n} s={s} />
      ))}
    </>
  )
}

export function settingsMatches(input: string) {
  const keywords = {
    Display: "theme dark light brightness night yellow warm eye comfort tint color colour",
    Minecraft: "game defaults ram memory mb java executable temurin extra jvm arguments flags backups world instance",
    Launcher: "archive archived restore instances folder files location directory proxy downloads network language date formatting reduce reduced motion animations desktop notifications system tray closing discord presence cloud backup recovery restore onedrive instance",
    About: "app version software update updates check download support donate donation ko-fi report bug github official mojang microsoft copyright made by sp0x3l youtube channel sp0x3lmc",
  }
  return Object.entries(keywords).filter(([key, words]) =>
    input.trim().toLowerCase().split(/\s+/).every(word => (key.toLowerCase() + " " + words).includes(word))
  ).map(([key]) => key)
}

export function Settings({ data }: { data: Dashboard }) {
  const { notify } = useUi()
  const [pane, choose] = useState("Display")
  const [query, search] = useState("")
  const matches = settingsMatches(query)
  const showing = query.trim() ? matches : [pane]
  const [s, set] = useState(data.settings)
  function patch(v: Partial<Config>) {
    set(Object.assign({}, s, v))
  }
  return (
    <>
      <div className="row">
        <h1 className="grow">Settings</h1>
        <label className="search"><Search size={16}/><input type="search" aria-label="Search settings"
          placeholder="Search settings" value={query} onChange={e => search(e.target.value)} /></label>
      </div>
      <div className="settings-layout">
        <nav aria-label="Settings sections" className="section-nav">
          {([["Display", Monitor], ["Minecraft", Box], ["Launcher", Settings2], ["About", Info]] as const).map(([name, Icon]) =>
            <button key={name} onClick={() => { search(""); choose(name) }} aria-pressed={showing.includes(name)}><Icon size={17} />{name}</button>
          )}
        </nav>
        <div className="stack">
          {!showing.length && <p role="status">No matching settings. Try “memory”, “theme” or “update”.</p>}
          {showing.includes("Display") && <Display />}
          {showing.includes("Minecraft") && (
            <div className="box stack">
              <h2>Game defaults</h2>
              <label>
                Memory · {s.ram} MB
                <input
                  type="range"
                  min="512"
                  max="32768"
                  step="512"
                  value={s.ram}
                  onChange={(e) => patch({ ram: Number(e.target.value) })}
                />
              </label>
              <label>
                Java executable
                <input
                  placeholder="Automatic · Temurin"
                  value={s.java}
                  onChange={(e) => patch({ java: e.target.value })}
                />
              </label>
              <label>
                Extra JVM arguments
                <input value={s.jvm} onChange={(e) => patch({ jvm: e.target.value })} />
              </label>
              <label>
                Keep backups per world or instance
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={s.backups}
                  onChange={(e) => patch({ backups: Number(e.target.value) })}
                />
              </label>
            </div>)}
          {showing.includes("Launcher") && <>
            <CloudBackups data={data} />
            {!!data.archived.length && (
              <details className="box">
                <summary className="cursor-pointer">Archived instances ({data.archived.length})</summary>
                <p className="my-3">These are hidden from the library. Their files are still on this computer.</p>
                {data.archived.map(item => (
                  <div key={item.id} className="row my-2">
                    <div className="min-w-0 grow">
                      <b className="block truncate">{item.name}</b>
                      <small>{item.loader} {item.version}</small>
                    </div>
                    <button className="soft" aria-label={"Restore " + item.name}
                      onClick={async () => {
                        if (await run("unarchive", item.id) !== undefined) notify(item.name + " restored to the library.")
                      }}>Restore</button>
                  </div>
                ))}
              </details>
            )}
            <div className="box stack">
              <h2>Launcher folder</h2>
              <p className="select-text">{data.root}</p>
              <button
                className="soft"
                onClick={async () => {
                  if (
                    await confirm(
                      "Copy launcher files to a new MornData folder? The original will stay in place as a safety copy.",
                    )
                  )
                    await run("moveFolder", "")
                }}
              >
                Choose a new location
              </button>
            </div>
            <div className="box stack">
              <label>
                Download proxy
                <input
                  placeholder="HTTP, HTTPS or SOCKS5 URL without credentials"
                  value={s.proxy}
                  onChange={(e) => patch({ proxy: e.target.value })}
                />
              </label>
              <label>
                Language and date formatting
                <select value={s.language} onChange={(e) => patch({ language: e.target.value })}>
                  <option value="en">English</option>
                  <option value="en-GB">English (UK)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </label>
              {(
                [
                  ["reduced", "Reduce motion"],
                  ["notifications", "Desktop notifications"],
                  ["tray", "Keep Morn in the system tray when closed"],
                  ["discord", "Share the current instance name on Discord"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="check">
                  <input
                    type="checkbox"
                    checked={s[k]}
                    disabled={k === "discord" && !data.discordConfigured}
                    onChange={(e) => patch({ [k]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
              {!data.discordConfigured && <p>Discord requires a build with a Discord application ID.</p>}
            </div>
          </>}
          {(showing.includes("Minecraft") || showing.includes("Launcher")) && <button
            className="primary"
            onClick={async () => {
              if (
                (s.java || s.jvm) &&
                !(await confirm("Use these trusted Java launch options for all instances?"))
              )
                return
              if ((await run("settings", "", s)) !== undefined) notify("Settings saved.")
            }}
          >
            Save settings
          </button>}
          {showing.includes("About") && <div className="box stack">
            <LauncherUpdate data={data} />
            <section className="creator">
              <div><b>Made by sp0x3l</b><small>© 2026 sp0x3l · Morn · GPL-3.0</small></div>
              <button className="soft" onClick={() => void invoke("open_channel").catch(e => notify(String(e)))}>
                <Play fill="currentColor"/>YouTube · @sp0x3lMC
              </button>
            </section>
            <button className="soft" onClick={() => void invoke("open_donation").catch(e => notify(String(e)))}>
              Support Morn · Optional donation
            </button>
            {data.support && (
              <button
                className="soft"
                onClick={() => void invoke("open_support").catch((e) => notify(String(e)))}
              >
                Report a bug on GitHub
              </button>
            )}
            <section className="row"><div><b>Mojang API access approved</b><p>Morn’s registered AppID is approved by Mojang Enforcement for Minecraft Java Edition service API access.</p></div></section>
            <p>Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.</p>
          </div>}
        </div>
      </div>
    </>
  )
}

export function Palette() {
  const { open, go } = useUi()
  const [query, search] = useState("")
  const list = useDashboard().data?.instances ?? []
  const cmds = (
    ["Home", "Instances", "Discover", "Activity", "Skins", "Friends", "Music", "Settings", "Servers", "Downloads"] as const
  ).map((page) => ({ label: String(page), action: () => go(page) }))
  cmds.push(
    { label: "Game notes", action: () => { open(null); void showNotes() } },
    { label: "Accounts", action: () => open("account") },
    { label: "Create instance", action: () => open("create") },
    { label: "Import", action: () => open("import") },
  )
  list.forEach((i) =>
    cmds.push({
      label: i.name + " · " + i.loader,
      action: () => {
        go("Detail", i)
      },
    }),
  )
  const results = cmds.filter((cmd) => cmd.label.toLowerCase().includes(query.toLowerCase()))
  return (
    <Dialog title="Quick commands" close={() => open(null)}>
      <input
        autoFocus
        type="search"
        placeholder="Find a page or instance"
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") results[0]?.action()
        }}
      />
      {results.map((item, n) => (
        <button className="soft" key={n} onClick={item.action}>
          {item.label}
        </button>
      ))}
      <small>Ctrl N · New instance · Ctrl J · Downloads · Ctrl , · Settings</small>
    </Dialog>
  )
}
