import { useState } from "react"
import {
  FolderOpen,
  ArrowLeft,
  Plus,
  Pin,
  MoreHorizontal,
  Play,
  Download,
  Upload,
  Lock,
  LockOpen,
  Trash2,
  Undo2,
} from "lucide-react"
import { defaults, loaders, supportsPerformance, type Instance } from "../lib/home"
import { run, useDashboard, useRead, usePlay } from "../lib/engine"
import { useUi } from "../lib/store"
import { Dialog, Status, stamp, goInstance, CopyText } from "./Shared"
import { Logs } from "./Tools"
import { DemoLaunch } from "./DemoLaunch"

export function Instances() {
  const list = useDashboard().data?.instances ?? []
  const { open, select, go } = useUi()
  const [filter, set] = useState("")
  const filtered = list.filter((i) =>
    (i.name + " " + i.loader + " " + i.version + " " + i.group)
      .toLowerCase()
      .includes(filter.toLowerCase()),
  )
  const groups = Array.from(new Set(filtered.map((i) => i.group)))
  return (
    <>
      <div className="row">
        <h1>Instances</h1>
        <span className="push" />
        <button className="soft" onClick={() => open("import")}>
          <Download />
          Import
        </button>
        <button className="primary" onClick={() => open("create")}>
          <Plus />
          Create
        </button>
      </div>
      <input
        aria-label="Filter instances"
        type="search"
        placeholder="Find an instance or group"
        value={filter}
        onChange={(e) => set(e.target.value)}
      />
      {!filtered.length && <p>No matching instances.</p>}
      {groups.map((group) => (
        <section key={group}>
          <h3>{group || "Your instances"}</h3>
          <div className="stack">
            {filtered
              .filter((i) => i.group === group)
              .map((i) => (
                <button
                  key={i.id}
                  className="box row instance-row"
                  onClick={() => {
                    select(i)
                    go("Detail")
                  }}
                >
                  <span className="instance-letter grid place-items-center">
                    {i.icon ? <img src={i.icon} alt="" /> : i.name.charAt(0)}
                  </span>
                  <span className="grow min-w-0">
                    <b className="block truncate">{i.name}</b>
                    <small>
                      {i.loader} {i.version} · {i.modCount} mods
                    </small>
                  </span>
                  {i.pinned && <Pin size={14} />}
                  <MoreHorizontal size={17} />
                </button>
              ))}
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
export function Editor({ current }: { current?: Instance }) {
  const [i, set] = useState(current ?? defaults())
  const [saving, busy] = useState(false)
  const { open, notify } = useUi()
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
        busy(true)
        const id = current ? await run("edit", current.id, i) : await run("create", "", i)
        busy(false)
        if (id) {
          goInstance(id)
          notify("Instance saved.")
        }
      }}
    >
      <label>
        Name
        <input required maxLength={60} value={i.name} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <Version item={i} set={set} />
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
            Back up this instance before playing when worlds exist
          </label>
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
        {current ? "Save changes" : "Create instance"}
      </button>
    </form>
  )
  if (!current)
    return (
      <Dialog title="Create instance" close={() => open(null)}>
        {form}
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
  const [checking, check] = useState(false)
  const updates = useRead("updates", i.id, {}, checking)
  const go = useUi((s) => s.go)
  return (
    <>
      <div className="row wrap">
        <button className="primary" onClick={() => go("Discover")}>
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
        <button className="soft" onClick={() => void run("rollback", i.id)}>
          <Undo2 />
          Undo last change
        </button>
      </div>
      {checking && (
        <>
          <Status query={updates} />
          {updates.data &&
            (updates.data.length ? (
              <button className="primary" onClick={() => void run("update", i.id)}>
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
      {query.data?.files.map((file) => (
        <div className="box row compact" key={file.path}>
          <div className="grow min-w-0">
            <b className="block truncate" title={file.path}>
              {file.path
                .split("/")
                .pop()
                ?.replace(/\.disabled$/, "")}
            </b>
            <small>
              {file.path.split("/")[0]} · {file.project ? "Modrinth" : "Local file"}
            </small>
          </div>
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
      <details>
        <summary>Performance profile · {i.profile || "Default"}</summary>
        <p id="profile-description">
          {supportsPerformance(i.loader)
            ? "Install compatible optimization mods and apply a memory or garbage collection preset."
            : `${i.loader} does not support these presets. Choose Fabric, Quilt or NeoForge.`}
        </p>
        <div className="row wrap">
          {["Max FPS", "Balanced", "Low-end PC"].map((mode) => (
            <button
              className="soft"
              key={mode}
              disabled={!supportsPerformance(i.loader)}
              aria-describedby="profile-description"
              onClick={() => void run("performance", i.id, { mode })}
            >
              {mode}
            </button>
          ))}
        </div>
      </details>
    </>
  )
}
function Worlds({ i }: { i: Instance }) {
  const q = useRead("worlds", i.id, {})
  const play = usePlay()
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
          <button className="primary" onClick={() => play(i, "world:" + world)}>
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
  const play = usePlay()
  const [code, share] = useState("")
  return (
    <>
      <button className="back row" onClick={() => go("Instances")}>
        <ArrowLeft size={14} /> Instances
      </button>
      <div className="row wrap">
        <div className="grow min-w-0">
          <h1>{i.name}</h1>
          <p>
            {i.loader} {i.loaderVersion} · Minecraft {i.version}
          </p>
        </div>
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
        <button className="primary" onClick={() => play(i)}>
          <Play />
          Play
        </button>
      </div>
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
          <Editor current={i} />
          <div className="row wrap">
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
        </>
      )}
    </>
  )
}
