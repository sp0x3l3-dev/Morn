import { expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { invoke } from "@tauri-apps/api/core"
import { Performance } from "../components/Performance"
import { defaults } from "./home"
import { run, type GraphicsPlan } from "./engine"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

const boost: GraphicsPlan = {
  restore: false,
  changes: [
    { key: "renderDistance", from: "12", to: "8" },
    { key: "particles", from: "0", to: "1" },
    { key: "renderClouds", from: '"true"', to: '"false"' },
    { key: "entityShadows", from: "true", to: "false" },
  ],
}

function render(plan: GraphicsPlan, playing = false) {
  const client = new QueryClient()
  client.setQueryData(["morn", "graphics", "one", {}], plan)
  client.setQueryData(["morn", "dashboard", "", {}], { job: playing ? ["game", { label: "Playing" }] : null })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}>
    <Performance close={vi.fn()} instance={{ ...defaults(), name: "PVP", id: "one" }} />
  </QueryClientProvider>)
  client.clear()
  return html
}

it("previews the exact graphics changes without running mod presets on Vanilla", () => {
  const html = render(boost)
  for (const label of ["12 chunks", "8 chunks", "Decreased", "Fancy", "Entity shadows", "Apply FPS boost"]) {
    expect(html).toContain(label)
  }
  expect(html.match(/disabled=""/g)).toHaveLength(3)
  expect(render(boost, true).match(/disabled=""/g)).toHaveLength(4)
})

it("handles a partial restore and lets users retain later changes", () => {
  const html = render({ restore: true, changes: [{ key: "renderDistance", from: "8", to: "12" }] })
  expect(html).toContain("Restore settings")
  expect(html).not.toContain("Apply FPS boost")
  expect(render({ restore: true, changes: [] })).toContain("Clear restore point")
  expect(render({ restore: false, changes: [] })).not.toContain("Apply FPS boost")
})

it("submits the displayed plan to Rust so a stale preview cannot overwrite new settings", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(4)
  expect(await run("tuneGraphics", "one", boost)).toBe(4)
  expect(invoke).toHaveBeenCalledWith("operate", {
    request: { action: "tuneGraphics", id: "one", args: boost },
  })
})
