import { useState, useEffect, useRef } from "react"
import { useAccounts } from "../lib/auth"
import { useUi } from "../lib/store"
import { run, useRead, type Skin } from "../lib/engine"
import { Status } from "./Shared"

function Character({ skin }: { skin: Skin }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, set] = useState(false)
  useEffect(() => {
    let stop = false
    let cleanup = () => {}
    async function render() {
      const { SkinViewer } = await import("skinview3d")
      if (stop || !ref.current) return
      const viewer = new SkinViewer({ canvas: ref.current, width: 210, height: 285, renderPaused: true })
      cleanup = () => viewer.dispose()
      await viewer.loadSkin(skin.image, { model: skin.variant === "slim" ? "slim" : "default" })
      if (stop) return
      viewer.playerObject.rotation.y = -0.28
      viewer.controls.enablePan = false
      viewer.controls.enableDamping = false
      viewer.controls.addEventListener("change", () => viewer.render())
      viewer.render()
    }
    void render().catch(() => {
      if (!stop) set(true)
    })
    return () => {
      stop = true
      cleanup()
    }
  }, [skin])
  return (
    <div className="viewer">
      {failed ? (
        <>
          <img alt="Skin texture" src={skin.image} />
          <p>3D preview requires WebGL.</p>
        </>
      ) : (
        <canvas aria-label="Drag to rotate skin" ref={ref} />
      )}
    </div>
  )
}

export function Skins() {
  const q = useRead("skins", "", {})
  const active = useAccounts().data?.accounts.find((p) => p.active && p.signedIn)
  const { open, notify } = useUi()
  const [id, choose] = useState("")
  const [name, setName] = useState("")
  const [tags, setTags] = useState("")
  const [filter, search] = useState("")
  const [variant, change] = useState("classic")
  const selected = q.data?.find((item) => item.id === id) ?? q.data?.[0]
  const account = active?.profile.id
  async function add(find: boolean) {
    const result = find
      ? await run("skinFind", "", { name, tags })
      : await run("skinFile", "", { name, tags, variant })
    if (result) {
      choose(result)
      setName("")
      setTags("")
      search("")
    }
  }
  return (
    <>
      <h1>Skins</h1>
      <div className="box stack">
        <div className="pair">
          <label>
            Skin name or Java username
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Tags
            <input value={tags} onChange={(e) => setTags(e.target.value)} />
          </label>
        </div>
        <div className="row wrap">
          <select aria-label="Arm model" value={variant} onChange={(e) => change(e.target.value)}>
            <option value="classic">Classic</option>
            <option value="slim">Slim</option>
          </select>
          <button className="primary" disabled={!name.trim()} onClick={() => void add(false)}>
            Import PNG
          </button>
          <button className="soft" disabled={!name.trim()} onClick={() => void add(true)}>
            Find by username
          </button>
        </div>
      </div>
      <Status query={q} />
      <div className="gallery-grid">
        <section className="stack">
          <input
            type="search"
            placeholder="Search skins and tags"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          {q.data
            ?.filter((s) => (s.name + " " + s.tags).toLowerCase().includes(filter.toLowerCase()))
            .map((s) => (
              <button
                className="box row"
                key={s.id}
                aria-pressed={s.id === selected?.id}
                onClick={() => choose(s.id)}
              >
                <img src={s.image} className="skin-texture" alt="" />
                <span>
                  <b>{s.name}</b>
                  <small>
                    {s.variant} · {s.tags}
                  </small>
                </span>
              </button>
            ))}
          {!q.data?.length && <p>Import a skin to preview it in 3D.</p>}
        </section>
        {selected && (
          <section className="box stack">
            <Character key={selected.id} skin={selected} />
            <button
              className="primary"
              onClick={async () => {
                if (!account) {
                  open("account")
                  return
                }
                if (
                  (await confirm("Set this skin on " + active?.profile.name + "?")) &&
                  (await run("skinApply", "", { skin: selected.id, account })) !== undefined
                )
                  notify("Skin applied.")
              }}
            >
              {account ? "Apply to " + active?.profile.name : "Sign in to apply"}
            </button>
            <details key={selected.id}>
              <summary>Edit saved skin</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  void run("saveSkin", "", {
                    skin: selected.id,
                    name: String(form.get("name")),
                    tags: String(form.get("tags")),
                  })
                }}
              >
                <label>
                  Name
                  <input required name="name" defaultValue={selected.name} />
                </label>
                <label>
                  Tags
                  <input name="tags" defaultValue={selected.tags} />
                </label>
                <button className="soft">Save</button>
                <button
                  type="button"
                  className="soft danger"
                  onClick={async () => {
                    if (await confirm("Delete the saved skin?"))
                      void run("skinDelete", "", { skin: selected.id })
                  }}
                >
                  Delete
                </button>
              </form>
            </details>
          </section>
        )}
      </div>
      {active && (
        <section className="box stack">
          <h3>Capes owned by {active.profile.name}</h3>
          <div className="row wrap">
            {active.profile.capes.map((cape) => (
              <button
                className="soft"
                key={cape.id}
                disabled={cape.active}
                onClick={() => void run("cape", "", { account: active.profile.id, cape: cape.id })}
              >
                {cape.alias ?? cape.id}
              </button>
            ))}
            <button
              className="soft"
              disabled={!active.profile.capes.some((c) => c.active)}
              onClick={() => void run("cape", "", { account: active.profile.id, cape: null })}
            >
              Remove cape
            </button>
          </div>
        </section>
      )}
    </>
  )
}
