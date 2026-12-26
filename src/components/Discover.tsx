import { useEffect, useState } from "react"
import { ArrowLeft, ChevronRight, Download, Search } from "lucide-react"
import { useUi, type Category } from "../lib/store"
import { run, useRead, type ProjectRef } from "../lib/engine"
import { Status, Target, goInstance } from "./Shared"
import { loaders } from "../lib/home"

const kinds = {
  mod: "Mods",
  modpack: "Modpacks",
  resourcepack: "Resource packs",
  shader: "Shaders",
  datapack: "Data packs",
}
function imageURL(url?: string | null) {
  return url?.startsWith("https://cdn.modrinth.com/") || url?.startsWith("https://cdn-raw.modrinth.com/")
    ? url
    : undefined
}

export function ProjectIcon({ hit }: { hit: Pick<ProjectRef, "title" | "icon_url"> }) {
  const src = imageURL(hit.icon_url)
  const [failed, setFailed] = useState<string>()
  return (
    <span className="project-icon icon-fallback" aria-hidden="true">
      {hit.title.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() || "M"}
      {src && src !== failed && (
        <img alt="" src={src} loading="lazy" onError={() => setFailed(src)} />
      )}
    </span>
  )
}

function ProjectPage({ hit, back }: { hit: ProjectRef; back: () => void }) {
  const i = useUi((s) => s.selected)
  const notify = useUi((s) => s.notify)
  const [release, choose] = useState("")
  const [world, setWorld] = useState("")
  const pack = hit.project_type === "modpack"
  const target = pack ? "" : i.id
  useEffect(() => { choose(""); setWorld("") }, [target])
  const [busy, set] = useState(false)
  const q = useRead("project", target, { project: hit.project_id })
  const p = q.data
  const recommended = p?.releases.find((v) => v.version_type === "release") ?? p?.releases[0]
  const chosen = p?.releases.find((v) => v.id === release)
  const v = chosen ?? recommended
  const version = chosen?.id ?? (p?.project_type === "mod" ? "" : v?.id ?? "")
  const worlds = useRead("worlds", i.id, {}, !!i.id && p?.project_type === "datapack")
  async function install() {
    if (!p || !v) return
    set(true)
    try {
      if (
        !(await confirm(
          "Install " +
            p.title +
            " and required dependencies? Only install trusted files. Mods can run code with your permissions.",
        ))
      )
        return
      const result = pack
        ? await run("installPack", "", { project: p.id, version: v.id })
        : await run("install", target, { project: p.id, version, world })
      if (typeof result === "string") goInstance(result)
      if (typeof result === "number") notify("Installed " + result + " files into " + i.name + ".")
    } finally {
      set(false)
    }
  }
  return (
    <>
      <button className="back row" onClick={back}>
        <ArrowLeft size={14} />
        Discover
      </button>
      <Status query={q} />
      {!i.id && !pack && <button className="soft" onClick={() => useUi.getState().open("create")}>Create an instance to install content</button>}
      {p && (
        <>
          <div className="row detail-head">
            <ProjectIcon hit={p} />
            <div>
              <h1>{p.title}</h1>
              <p>
                {hit.author && "by " + hit.author + " · "}{p.downloads.toLocaleString()} downloads
              </p>
            </div>
          </div>
          <p>{p.description}</p>
          <div className="box stack">
            {pack ? (
              <p>Creates a separate instance with the game version and loader from the pack.</p>
            ) : i.id ? (
              <label>Target instance<Target /></label>
            ) : null}
            {v ? (
              <label>
                {pack ? "Pack release" : "Compatible release"}
                <select value={version} onChange={(e) => choose(e.target.value)}>
                  {p.project_type === "mod" && <option value="">Auto · {recommended?.version_number} · {i.loader} {i.version}</option>}
                  {p.releases.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}{!pack && !item.name.includes(item.version_number) ? " · " + item.version_number : ""}{pack ? " · " + item.game_versions.join(", ") + " · " + item.loaders.join(", ") : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>{pack ? "No .mrpack releases available." : "No compatible release for " + i.loader + " " + i.version + "."}</p>
            )}
            {p.project_type === "datapack" && (
              <label>
                World
                <select value={world} onChange={(e) => setWorld(e.target.value)}>
                  <option value="">Choose a world</option>
                  {worlds.data?.worlds.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="primary"
              disabled={busy || !v || (!pack && !i.id) || (p.project_type === "datapack" && !world)}
              onClick={install}
            >
              <Download />
              {busy
                ? "Installing"
                : p.project_type === "modpack"
                  ? "Install as a new instance"
                  : i.id ? "Install into " + i.name : "Select an instance"}
            </button>
          </div>
          {!!p.gallery?.length && (
            <div className="gallery">
              {p.gallery.map(
                (g) =>
                  imageURL(g.url) && (
                    <img
                      src={imageURL(g.url)}
                      alt={g.title ?? ""}
                      key={g.url}
                      loading="lazy"
                      onError={(event) => { event.currentTarget.hidden = true }}
                    />
                  ),
              )}
            </div>
          )}
          <details>
            <summary>Changelog · {v?.version_number}</summary>
            <div className="markdown">{v?.changelog || "No notes provided."}</div>
          </details>
          <details>
            <summary>Project description</summary>
            <div className="markdown">{p.body}</div>
          </details>
        </>
      )}
    </>
  )
}
export function Discover() {
  const i = useUi((s) => s.selected)
  const { project: hit, category: kind, go } = useUi()
  const [text, type] = useState("")
  const [query, debounce] = useState("")
  const [sort, sortBy] = useState("relevance")
  const [version, target] = useState(kind === "modpack" || !i.id ? "" : i.version)
  const [loader, select] = useState(kind === "modpack" || i.loader === "Vanilla" ? "" : i.loader.toLowerCase())
  const [category, filter] = useState("")
  const [offset, skip] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => {
      debounce(text)
      skip(0)
    }, 340)
    return () => clearTimeout(timer)
  }, [text])
  const versions = useRead("versions", "", {})
  const results = useRead(
    "search",
    "",
    {
      query,
      kind,
      sort,
      version,
      loader: kind === "mod" || kind === "modpack" ? loader : "",
      category,
      offset,
    },
    !hit,
  )
  useEffect(() => {
    document.querySelector("main:not([hidden])")?.scrollTo(0, 0)
  }, [hit, offset])
  if (hit) return <ProjectPage key={hit.project_id} hit={hit} back={() => go("Discover", undefined, kind)} />
  return (
    <>
      <div className="row">
        <h1 className="grow">Discover</h1>
        <small>Modrinth</small>
      </div>
      <div className="tabs">
        {Object.entries(kinds).map(([k, label]) => (
          <button
            aria-pressed={kind === k}
            key={k}
            onClick={() => {
              go("Discover", undefined, k as Category)
              select(k === "mod" && i.loader !== "Vanilla" ? i.loader.toLowerCase() : "")
              target(k === "modpack" || !i.id ? "" : i.version)
              filter("")
              skip(0)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="search">
        <Search size={16} />
        <input
          type="search"
          placeholder="Search Modrinth"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <div className="discovery">
        <aside className="filters box">
            <h3>Filters</h3>
            <span>Game version</span>
            <select
              aria-label="Game version"
              value={version}
              onChange={(e) => {
                target(e.target.value)
                skip(0)
              }}
            >
              <option value="">All versions</option>
              {Array.from(
                new Set(
                  [i.version].concat(
                    (versions.data ?? []).filter((v) => v.type === "release").map((v) => v.id),
                  ),
                ),
              )
                .filter(Boolean)
                .map((v) => (
                  <option key={v}>{v}</option>
                ))}
            </select>
            {(kind === "mod" || kind === "modpack") && (
              <><span>Loader</span><select
                aria-label="Loader"
                value={loader}
                onChange={(e) => {
                  select(e.target.value)
                  skip(0)
                }}
              >
                <option value="">Any loader</option>
                {loaders.slice(1).map((l) => (
                  <option key={l} value={l.toLowerCase()}>
                    {l}
                  </option>
                ))}
              </select></>
            )}
            <span>Category</span>
            <select
              aria-label="Category"
              value={category}
              onChange={(e) => {
                filter(e.target.value)
                skip(0)
              }}
            >
              <option value="">All categories</option>
              {(kind === "shader"
                ? ["realistic", "fantasy", "potato", "colored-lighting"]
                : kind === "resourcepack"
                  ? ["16x", "32x", "64x", "vanilla-like", "gui"]
                  : [
                      "adventure",
                      "optimization",
                      "technology",
                      "worldgen",
                      "magic",
                      "decoration",
                      "utility",
                      "library",
                      "multiplayer",
                    ]
              ).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <span>Sort by</span>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => {
                sortBy(e.target.value)
                skip(0)
              }}
            >
              <option value="relevance">Relevance</option>
              <option value="downloads">Downloads</option>
              <option value="newest">Newest</option>
              <option value="updated">Updated</option>
              <option value="follows">Followers</option>
            </select>
            <button className="soft" onClick={() => {
              target(""); select(""); filter(""); sortBy("relevance"); skip(0)
            }}>Clear filters</button>
        </aside>
        <section className="stack">
          <Status query={results} />
          {results.data?.hits.length === 0 && <p>No results. Try clearing a filter.</p>}
          {results.data?.hits.map((row) => (
            <button className="box row project" key={row.project_id} onClick={() => go("Discover", undefined, kind, row)}>
              <ProjectIcon hit={row} />
              <span className="grow min-w-0">
                <b>{row.title}</b> <small className="inline">by {row.author}</small>
                <span className="desc">{row.description}</span>
              </span>
              <small className="downloads-count"><Download size={14} />{Intl.NumberFormat(undefined, { notation: "compact" }).format(row.downloads)}</small>
              <ChevronRight size={17} />
            </button>
          ))}
          {results.data && (
            <div className="row">
              <button className="soft" disabled={!offset} onClick={() => skip(offset - 18)}>
                Previous
              </button>
              <span className="grow">{results.data.total_hits.toLocaleString()} projects</span>
              <button
                className="soft"
                disabled={offset + 18 >= results.data.total_hits}
                onClick={() => skip(offset + 18)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
