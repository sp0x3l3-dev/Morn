import { PlayButton, useGameBusy } from "./PlayButton"
import { useState } from "react"
import {
  FolderOpen,
  Gauge,
  Search,
  Plus,
  ArrowDownAZ,
  Download,
  Upload,
  Lock,
  LockOpen,
  Trash2,
  Undo2,
} from "lucide-react"
import { defaults, loaders, type Instance } from "../lib/home"
import { run, useDashboard, useRead, usePlay, useOfflinePlay, offlineSupported } from "../lib/engine"
import { useUi } from "../lib/store"
import { Dialog, Status, stamp, goInstance, CopyText } from "./Shared"
import { showNotes } from "./Notes"
import { Logs } from "./Tools"
import { Performance } from "./Performance"
import { DemoLaunch } from "./DemoLaunch"

import { InstanceCard } from "./Home"
import { InstanceIcon } from "./InstanceIcon"
import { ProjectIcon } from "./Discover"

export function Instances() {
  const list = useDashboard().data?.instances ?? []
  const { open } = useUi()
  const [filter, set] = useState("")
  const [order, sort] = useState("pinned")
  const summary = useRead("activity", "", {}).data
  const seconds = new Map<string, number>()
  for (const s of summary?.sessions ?? []) seconds.set(s.instance, (seconds.get(s.instance) ?? 0) + s.seconds)
  const filtered = list.filter((i) =>
    [i.name, i.loader, i.version, i.group].join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  )
  if (order === "time") filtered.sort((a,b) => (seconds.get(b.id) ?? 0) - (seconds.get(a.id) ?? 0))
  if (order === "recent") filtered.sort((a, b) => b.lastPlayed - a.lastPlayed)
  if (order === "name") filtered.sort((a, b) => a.name.localeCompare(b.name))
  const groups = Array.from(new Set(filtered.map((i) => i.group)))
  return (
    <>
      <div className="row wrap">
        <h1>Instances</h1>
        <span className="push" />
        <button className="soft" onClick={() => open("import")}><Download />Import</button>
        <button className="primary" onClick={() => open("create")}><Plus />Create instance</button>
      </div>
      <div className="row">
        <label className="search grow">
          <Search size={16} />
          <input aria-label="Filter instances" type="search" placeholder="Find an instance, version or group"
            value={filter} onChange={(e) => set(e.target.value)} />
        </label>
        <ArrowDownAZ size={18} />
        <select aria-label="Sort instances" value={order} onChange={(e) => sort(e.target.value)}>
          <option value="pinned">Pinned first</option><option value="recent">Last played</option><option value="name">Name</option><option value="time">Most played</option>
        </select>
      </div>
      {!filtered.length && <p className="box">{list.length ? "No matching instances." : "Create or import your first instance to start playing."}</p>}
      {groups.map((group) => (
        <section key={group} className="shelf">
          <h3>{group || "Your instances"}</h3>
          <div className="instance-grid">
            {filtered.filter((i) => i.group === group).map((i) => <InstanceCard key={i.id} instance={i} />)}
          </div>
        </section>
      ))}
    </>
  )
}

function Version({ item, set }: { item: Instance; set: (i: Instance) => void }) {
  const [snapshots, snap] = useState(false)
  const versions = useRead("versions", "", {})
  const builds = useRead(
    "loaders",
    "",
    { loader: item.loader, version: item.version },
    item.loader !== "Vanilla",
  )
  const options = new Set(
    [item.version].concat(
      (versions.data ?? []).filter((v) => snapshots || v.type === "release").map((v) => v.id),
    ),
  )
  return (
    <>
      <div className="pair">
        <label>
          Game version
          <select
            value={item.version}
            onChange={(e) => set(Object.assign({}, item, { version: e.target.value, loaderVersion: "" }))}
          >
            {Array.from(options).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Loader
          <select
            value={item.loader}
            onChange={(e) =>
              set(
                Object.assign({}, item, {
                  loader: e.target.value as Instance["loader"],
                  loaderVersion: "",
                }),
              )
            }
          >
            {loaders.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={snapshots} onChange={(e) => snap(e.target.checked)} />
        Include snapshots
      </label>
      <Status query={versions} />
      {item.loader !== "Vanilla" && (
        <>
          <label>
            Loader version
            <select
              value={item.loaderVersion}
              onChange={(e) => set(Object.assign({}, item, { loaderVersion: e.target.value }))}
            >
              <option value="">Automatic</option>
              {Array.from(new Set([item.loaderVersion].concat(builds.data ?? [])))
                .filter(Boolean)
                .map((v) => (
                  <option key={v}>{v}</option>
                ))}
            </select>
          </label>
          <Status query={builds} />
          {builds.data?.length === 0 && (
            <p className="warning">No matching loader builds. Choose another version.</p>
          )}
        </>
      )}
    </>
  )
}
function OptiFineImport() {
  const [version, changeVersion] = useState("1.21.11")
  const [loader, changeLoader] = useState<"Forge" | "NeoForge">("Forge")
  const [loaderVersion, select] = useState("")
  const [busy, setBusy] = useState(false)
  const versions = useRead("versions", "", {})
  const builds = useRead("loaders", "", { version, loader })
  const gameVersions = new Set([version, ...(versions.data ?? []).filter(v => v.type === "release").map(v => v.id)])
  const ready = !!loaderVersion && builds.data?.includes(loaderVersion)
  async function choose() {
    if (busy || !ready) return
    setBusy(true)
    try {
      const id = await run("importOptifine", "", { version, loader, loaderVersion })
      if (id) goInstance(id)
    } finally { setBusy(false) }
  }
  return (
    <div className="stack">
      <p>Download a compatible JAR from optifine.net/downloads. Match the game and loader build listed beside that download. Entries marked N/A are unsupported.</p>
      <button className="soft" onClick={() => {
        void navigator.clipboard.writeText("https://optifine.net/downloads")
          .then(() => useUi.getState().notify("OptiFine downloads link copied."))
          .catch(() => useUi.getState().notify("Open https://optifine.net/downloads in your browser."))
      }}>Copy official download link</button>
      <div className="pair">
        <label>Game version
          <select disabled={busy} value={version} onChange={e => { changeVersion(e.target.value); select("") }}>
            {Array.from(gameVersions).map(v => <option key={v}>{v}</option>)}
          </select>
        </label>
        <label>Loader
          <select disabled={busy} value={loader} onChange={e => { changeLoader(e.target.value === "Forge" ? "Forge" : "NeoForge"); select("") }}>
            <option>Forge</option><option>NeoForge</option>
          </select>
        </label>
      </div>
      <Status query={versions} />
      <label>Loader build
        <select disabled={busy || !builds.data?.length} value={loaderVersion} onChange={e => select(e.target.value)}>
          <option value="">Choose the matching build</option>
          {builds.data?.map(v => <option key={v}>{v}</option>)}
        </select>
      </label>
      <Status query={builds} />
      {builds.data?.length === 0 && <p>No builds for this combination.</p>}
      <small>Use only a trusted, original OptiFine HD U file. The JAR will run with your permissions when you play.</small>
      <button className="primary" disabled={!ready || busy} onClick={choose}>
        <FolderOpen />{busy ? "Importing" : "Choose JAR and create instance"}
      </button>
    </div>
  )
}

export function Editor({ current }: { current?: Instance }) {
  const [i, set] = useState(current ?? defaults())
  const [saving, busy] = useState(false)
  const [syncError, setSyncError] = useState("")
  const syncMods = current && (current.version !== i.version || current.loader !== i.loader || current.loaderVersion !== i.loaderVersion)
  const { open, notify, go } = useUi()
  const [source, switchSource] = useState("Custom")
  function patch(value: Partial<Instance>) {
    set(Object.assign({}, i, value))
  }
  const form = (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        if (saving) return
        if (
          (i.pre || i.post || i.env || i.jvm || i.java) &&
          !(await window.confirm(
            "These local commands and runtime options can execute code with your permissions. Save only entries you trust?",
          ))
        )
          return
        setSyncError("")
        busy(true)
        const id = current ? await run("edit", current.id, i) : await run("create", "", i)
        busy(false)
        if (id) {
          goInstance(id)
          notify(syncMods ? "Instance saved. Mods synced for " + i.loader + " " + i.version + "." : "Instance saved.")
        } else if (syncMods) {
          setSyncError(useUi.getState().notice)
        }
      }}
    >
      <label>
        Name
        <input required maxLength={60} value={i.name} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <Version item={i} set={next => { setSyncError(""); set(next) }} />
      {syncMods && (
        <div className="stack" aria-live="polite">
          <strong>Sync mods for {i.loader} {i.version}</strong>
          <small>
            Morn checks enabled and disabled mods on Modrinth, including older builds.
            It sends file hashes to identify local mods. If any mod has no match or a lock blocks the change,
            Morn keeps the current setup.
          </small>
          <small>Back up worlds before switching versions. Opening a newer world in an older game can damage it.</small>
          {syncError && <p className="warning" role="alert">{syncError}</p>}
        </div>
      )}
      <label>
        Group
        <input value={i.group} onChange={(e) => patch({ group: e.target.value })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={i.pinned} onChange={(e) => patch({ pinned: e.target.checked })} />
        Pin this instance
      </label>
      {current && (
        <>
          <div className="row">
            <button type="button" className="soft" onClick={() => void run("icon", i.id)}>
              <Upload />
              Choose PNG icon
            </button>
          </div>
          <label>
            Memory · {i.ram ? i.ram + " MB" : "Use launcher default"}
            <input
              type="range"
              min="0"
              max="32768"
              step="512"
              value={i.ram}
              onChange={(e) => patch({ ram: Number(e.target.value) })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={i.automaticBackup}
              onChange={(e) => patch({ automaticBackup: e.target.checked })}
            />
            Back up in the background after Minecraft closes normally
          </label>
          <small>Applies when worlds exist. Starting another task can skip an unfinished backup. Use Worlds for a manual backup before playing.</small>
          <label>
            Quick Play
            <input
              placeholder="server:play.example.org or world:Survival"
              value={i.quick}
              onChange={(e) => patch({ quick: e.target.value })}
            />
          </label>
          <details>
            <summary>Java, environment and hooks</summary>
            <div className="stack">
              <label>
                Java executable
                <input value={i.java} onChange={(e) => patch({ java: e.target.value })} />
              </label>
              <label>
                JVM arguments
                <input value={i.jvm} onChange={(e) => patch({ jvm: e.target.value })} />
              </label>
              <label>
                Environment · one NAME=value per line
                <textarea value={i.env} onChange={(e) => patch({ env: e.target.value })} />
              </label>
              <p>
                Use absolute paths, forward slashes and quotes around paths with spaces. These fields are
                stored locally in plain text. Keep credentials out of them.
              </p>
              <label>
                Before launch
                <input value={i.pre} onChange={(e) => patch({ pre: e.target.value })} />
              </label>
              <label>
                After exit
                <input value={i.post} onChange={(e) => patch({ post: e.target.value })} />
              </label>
            </div>
          </details>
        </>
      )}
      <button disabled={saving || !i.name.trim()} className="primary">
        {syncMods ? (saving ? "Syncing mods…" : "Save & sync mods") : current ? "Save changes" : "Create instance"}
      </button>
    </form>
  )
  if (!current)
    return (
      <Dialog title="Create instance" close={() => open(null)}>
        <div className="tabs">
          {["Custom", "Modpacks", "OptiFine"].map(name => (
            <button key={name} disabled={saving} aria-pressed={source === name} onClick={() => switchSource(name)}>{name}</button>
          ))}
        </div>
        {source === "OptiFine" ? <OptiFineImport /> : source === "Modpacks" ? (
          <div className="stack">
            <p>Choose a pack and a release. Morn sets up a new instance with its own mods, game version and loader.</p>
            <button className="primary" onClick={() => go("Discover", undefined, "modpack", {
              project_id: "1KVo5zza", project_type: "modpack", title: "Fabulously Optimized",
            })}>Fabulously Optimized</button>
            <button className="soft" onClick={() => go("Discover", undefined, "modpack")}><Search />Browse all modpacks</button>
            <button className="soft" onClick={() => open("import")}><Download />Import a local pack</button>
          </div>
        ) : form}
      </Dialog>
    )
  return <div className="box">{form}</div>
}

export function Importer() {
  const [mode, set] = useState("pack")
  const [code, change] = useState("")
  const [version, pick] = useState("1.21.11")
  const open = useUi((s) => s.open)
  const [busy, wait] = useState(false)
  return (
    <Dialog title="Import instance" close={() => open(null)}>
      <select aria-label="Import format" value={mode} onChange={(e) => set(e.target.value)}>
        <option value="pack">Modrinth .mrpack or CurseForge .zip</option>
        <option value="prism">Prism instance folder</option>
        <option value="vanilla">Vanilla game folder</option>
        <option value="code">Morn share code</option>
      </select>
      {mode === "code" && (
        <label>
          Share code
          <textarea value={code} onChange={(e) => change(e.target.value)} />
        </label>
      )}
      {mode === "vanilla" && (
        <label>
          Game version
          <input value={version} onChange={(e) => pick(e.target.value)} />
        </label>
      )}
      <p>
        Only import packs and mods you trust. They can run code on your device. CurseForge downloads need a
        local API key.
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          wait(true)
          const id =
            mode === "code"
              ? await run("receive", "", { code })
              : await run("import", "", { mode, version })
          wait(false)
          if (id) goInstance(id)
        }}
      >
        {busy
          ? "Importing"
          : mode === "code"
            ? "Import code"
            : mode === "pack"
              ? "Choose archive"
              : "Choose folder"}
      </button>
    </Dialog>
  )
}

function Content({ i }: { i: Instance }) {
  const query = useRead("content", i.id, {})
  const icons = useRead("projectIcons", i.id, {}, !!query.data?.files.some(f => f.project))
  const [text, filter] = useState("")
  const [status, mode] = useState("all")
  const visible = query.data?.files.filter(f => {
    const disabled = f.path.endsWith(".disabled")
    const matches = status === "all" || (status === "locked" ? f.locked : status === "disabled" ? disabled : !disabled)
    return matches && [f.path, f.version, f.project].join(" ").toLowerCase().includes(text.trim().toLowerCase())
  })
  const [checking, check] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState("")
  const [performance, showPerformance] = useState(false)
  const updates = useRead("updates", i.id, {}, checking)
  const go = useUi((s) => s.go)
  return (
    <>
      <div className="row wrap">
        <button className="primary" onClick={() => go("Discover", i)}>
          <Plus />
          Add content
        </button>
        <button
          className="soft"
          onClick={() => {
            check(true)
            void updates.refetch()
          }}
        >
          Check updates
        </button>
        {i.loader !== "Vanilla" && query.data?.files.some(file => file.path.startsWith("mods/")) && (
          <button className="soft" disabled={syncing} onClick={async () => {
            if (!window.confirm(
              "Sync every mod for " + i.loader + " " + i.version + "? Morn checks file hashes with Modrinth and may upgrade or downgrade mods. Your worlds stay untouched. You can undo this change from Content.",
            )) return
            setSyncing(true)
            setSyncError("")
            check(false)
            try {
              const count = await run("update", i.id, { syncMods: true })
              if (count === undefined) setSyncError(useUi.getState().notice)
              else useUi.getState().notify("Synced " + count + (count === 1 ? " mod" : " mods") + " for " + i.loader + " " + i.version + ".")
            } finally {
              setSyncing(false)
            }
          }}>
            {syncing ? "Syncing mods…" : "Sync mods"}
          </button>
        )}
        <button className="soft" onClick={() => showPerformance(true)}>
          <Gauge />
          Performance
        </button>
        <button className="soft" onClick={() => void run("rollback", i.id)}>
          <Undo2 />
          Undo last change
        </button>
      </div>
      {performance && <Performance instance={i} close={() => showPerformance(false)} />}
      {syncError && <p className="warning" role="alert">{syncError}</p>}
      {checking && (
        <>
          <Status query={updates} />
          {updates.data &&
            (updates.data.length ? (
              <button className="primary" onClick={() => void run("update", i.id, {})}>
                Update all ({updates.data.length})
              </button>
            ) : (
              <p>All managed projects are up to date.</p>
            ))}
        </>
      )}
      <Status query={query} />
      {query.data?.warnings.map((w) => (
        <p className="warning" key={w}>
          {w}
        </p>
      ))}
      {!query.data?.files.length && <p>Install a mod, shader or resource pack from Discover.</p>}
      {!!query.data?.files.length && <div className="row wrap">
        <label className="search grow"><Search size={16}/><input type="search" aria-label="Filter content"
          placeholder="Search files or versions" value={text} onChange={e => filter(e.target.value)}/></label>
        <select aria-label="Content status" value={status} onChange={e => mode(e.target.value)}>
          <option value="all">All content</option><option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option><option value="locked">Locked</option>
        </select>
        <small>{visible?.length} of {query.data.files.length}</small>
      </div>}
      {!!query.data?.files.length && !visible?.length && <p>No files match these filters.</p>}
      {visible?.map((file) => (
        <div className="box row compact content-file" key={file.path}>
          <ProjectIcon hit={{
            title: file.path.split("/").pop() || file.path,
            icon_url: file.project ? icons.data?.[file.project] ?? null : null,
          }}/>
          <div className="grow min-w-0">
            <b className="block truncate" title={file.path}>
              {file.path
                .split("/")
                .pop()
                ?.replace(/\.disabled$/, "")}
            </b>
            <small>
              {file.version && <strong className="mod-version">{file.version} · </strong>}
              {file.path.split("/")[0]} · {file.project ? "Modrinth" : "Local file"}
              {file.path.endsWith(".disabled") && " · Disabled"}
            </small>
          </div>
          {file.project && <button className="soft" onClick={() => {
            const kind = file.path.startsWith("mods/") ? "mod" : file.path.startsWith("shaderpacks/") ? "shader" :
              file.path.startsWith("saves/") ? "datapack" : "resourcepack"
            go("Discover",i,kind,{ project_id:file.project!, title:file.path.split("/").pop()!, project_type:kind })
          }}>Versions</button>}
          {file.project && (
            <button
              className="tool"
              title={file.locked ? "Unlock" : "Lock version"}
              onClick={() => void run("lock", i.id, { path: file.path })}
            >
              {file.locked ? <Lock /> : <LockOpen />}
            </button>
          )}
          <button className="soft" onClick={() => void run("toggle", i.id, { path: file.path })}>
            {file.path.endsWith(".disabled") ? "Enable" : "Disable"}
          </button>
          <button
            className="tool danger"
            title="Remove"
            onClick={async () => {
              if (await confirm("Remove " + file.path + "?")) void run("remove", i.id, { path: file.path })
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  )
}
function Worlds({ i }: { i: Instance }) {
  const q = useRead("worlds", i.id, {})
  const play = usePlay()
  const gameBusy = useGameBusy()
  return (
    <>
      <Status query={q} />
      <div className="row">
        <h3>Worlds</h3>
        <button className="soft" onClick={() => void run("backup", i.id, { world: "" })}>
          Back up instance
        </button>
      </div>
      {!q.data?.worlds.length && <p>No saved worlds in this instance.</p>}
      {q.data?.worlds.map((world) => (
        <div key={world} className="box row">
          <b className="grow">{world}</b>
          <button className="soft" onClick={() => void run("backup", i.id, { world })}>
            Back up
          </button>
          <button className="primary" disabled={gameBusy} onClick={() => play(i, "world:" + world)}>
            Play
          </button>
        </div>
      ))}
      <h3>Backups</h3>
      {q.data?.backups.map((b) => (
        <div className="box row" key={b.key}>
          <div className="grow">
            <b>{b.world || "Full instance"}</b>
            <small>{stamp(b.time)}</small>
          </div>
          <button
            className="soft"
            onClick={async () => {
              if (await confirm("Restore this backup and move the current files to local trash?"))
                void run("restore", i.id, { key: b.key })
            }}
          >
            Restore
          </button>
        </div>
      ))}
    </>
  )
}
export function Detail({ i }: { i: Instance }) {
  const [tab, set] = useState("Content")
  const { go, notify } = useUi()
  const gameBusy = useGameBusy()
  const offline = useOfflinePlay()
  const [code, share] = useState("")
  const [exporting, setExporting] = useState(false)
  return (
    <>
      <div className="row wrap detail-head">
        <InstanceIcon item={i} />
        <div className="grow min-w-0">
          <h1>{i.name}</h1>
          <p>
            {i.loader} {i.loaderVersion} · Minecraft {i.version}
          </p>
        </div>
        <button className="soft" onClick={() => void showNotes(i.id)}>Notes</button>
        <button className="tool" title="Open instance folder" onClick={() => void run("folder", i.id)}>
          <FolderOpen />
        </button>
        <button
          className="soft"
          title="Verify game files without launching"
          onClick={async () => {
            const r = await run("prepare", i.id)
            if (r) notify("Ready · " + r.version + " · Java " + r.java)
          }}
        >
          Prepare
        </button>
        <PlayButton instance={i}/>
      </div>
      {offlineSupported(i) && <div className="row wrap box">
        <div className="grow">
          <strong>Singleplayer offline</strong>
          <p>{offline.ready ? "Play local worlds without refreshing your saved account. Multiplayer and Realms are disabled." : "Verify Minecraft ownership while connected once. A saved, unexpired session is needed for offline play."}</p>
          <small>Vanilla only · Prepare game files and managed Java while connected.</small>
        </div>
        <button className="soft" disabled={gameBusy || !offline.ready} onClick={() => offline.play(i)}>Play offline</button>
      </div>}
      <div className="tabs">
        {["Content", "Worlds", "Logs", "Options"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => set(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Content" && <Content i={i} />}
      {import.meta.env.DEV && tab === "Content" && i.loader === "Vanilla" && (
        <DemoLaunch key={i.id + i.version + i.ram} instance={i} />
      )}
      {tab === "Worlds" && <Worlds i={i} />}
      {tab === "Logs" && <Logs i={i} />}
      {tab === "Options" && (
        <>
          <div className="row wrap">
            <button className="soft" disabled={exporting} onClick={async () => {
              setExporting(true)
              try {
                if (await run("export", i.id)) notify(i.name + " exported as .mrpack.")
              } finally {
                setExporting(false)
              }
            }}>
              <Upload />{exporting ? "Exporting" : "Export .mrpack"}
            </button>
            <button
              className="soft"
              onClick={async () => {
                const id = await run("clone", i.id)
                if (id) goInstance(id)
              }}
            >
              Clone
            </button>
            <button
              className="soft"
              onClick={async () => {
                const s = await run("share", i.id)
                if (s) share(s)
              }}
            >
              Share code
            </button>
            <button
              className="soft"
              title="Remove from the library without deleting files"
              onClick={async () => {
                if (await run("archive", i.id) !== undefined) {
                  go("Instances")
                  notify(i.name + " archived. Restore it in Settings → Launcher.")
                }
              }}
            >
              Archive
            </button>
            <button
              className="soft danger"
              onClick={async () => {
                if (
                  (await confirm("Move this instance and all its worlds to local trash?")) &&
                  (await run("delete", i.id)) !== undefined
                )
                  go("Instances")
              }}
            >
              Delete
            </button>
          </div>
          {code && (
            <div className="box stack">
              <p>
                This code shares the loader, version and supported pack files. Worlds and settings stay
                private.
              </p>
              <textarea readOnly value={code} />
              <CopyText value={code} />
            </div>
          )}
          <Editor key={JSON.stringify([i.id, i.version, i.loader, i.loaderVersion])} current={i} />
        </>
      )}
    </>
  )
}
