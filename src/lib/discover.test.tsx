import { afterEach, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { Discover, ProjectIcon } from "../components/Discover"
import { defaults } from "./home"
import { useUi } from "./store"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

const first = { ...defaults(), id: "a", name: "Adventure", loader: "Fabric" as const }
const second = { ...first, id: "b", name: "Building" }
const hit = {
  project_id: "testmod", project_type: "mod", title: "Test mod", author: "Test",
  downloads: 20, icon_url: "https://cdn.modrinth.com/data/testmod/icon.png", description: "A mod",
}
// Zustand's server renderer reads the initial snapshot, not updates from setState.
const snapshot = useUi.getInitialState()
const initial = { ...snapshot }
afterEach(() => { Object.assign(snapshot, initial) })

function discover(id: string, detail = false) {
  const client = new QueryClient()
  const selected = first.id === id ? first : second
  Object.assign(snapshot, { selected, category: "mod", project: detail ? hit : null })
  client.setQueryData(["morn", "dashboard", "", {}], { instances: [first, second] })
  client.setQueryData(["morn", "search", "", {
    query: "", kind: "mod", sort: "relevance", version: first.version,
    loader: "fabric", category: "", offset: 0,
  }], { hits: [hit], total_hits: 1 })
  client.setQueryData(["morn", "installedMods", first.id, {}], {
    testmod: { version: "r", locked: false, disabled: true },
  })
  client.setQueryData(["morn", "installedMods", second.id, {}], {})
  client.setQueryData(["morn", "project", id, { project: hit.project_id }], {
    ...hit, id: hit.project_id, gallery: [], body: "", releases: [{
      name: "Release", id: "r", version_number: "1", version_type: "release", changelog: null,
    }],
  })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}><Discover/></QueryClientProvider>)
  client.clear()
  return html
}

it("keeps disabled mods downloaded only in the instance that owns them", () => {
  const a = discover(first.id), b = discover(second.id)
  expect(a).toContain('data-installed="true"')
  expect(a).toMatch(/class="soft quick-add downloaded"[^>]*disabled/)
  expect(a).toContain("Already downloaded")
  expect(b).toContain('class="primary quick-add"')
  expect(b).toContain("Add · Test mod · Building")
  expect(b).not.toContain("Already downloaded")
})

it("shows download status and retains version selection in the project view", () => {
  expect(discover(first.id, true)).toContain("Already downloaded")
  expect(discover(first.id, true)).toContain("Compatible release")
  expect(discover(second.id, true)).toContain("Install into Building")
})

it("only loads project icons from the approved Modrinth image hosts", () => {
  expect(renderToStaticMarkup(<ProjectIcon hit={hit}/>)).toContain(hit.icon_url)
  const other = { ...hit, icon_url: "https://cdn.modrinth.com.example.org/icon.png" }
  expect(renderToStaticMarkup(<ProjectIcon hit={other}/>)).not.toContain("<img")
})
