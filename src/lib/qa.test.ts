import { afterEach, expect, it, vi } from "vitest"
import { invoke } from "@tauri-apps/api/core"
import { run } from "./engine"
import { supportsPerformance } from "./home"
import { progressView, type Metrics } from "./progress"
import { useUi } from "./store"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

function metrics(): Metrics {
  return {
    key: "one",
    label: "Downloading",
    paused: false,
    done: 1,
    total: 5,
    preparation: { completed: 2, total: 7, instance: "Survival", step: "Game client" },
    transfer: { received: 1024, expected: 4096, speed: 512 },
  }
}

afterEach(() => {
  useUi.getState().notify("")
  vi.useRealTimers()
  vi.clearAllMocks()
})

it("shows the byte count separately from preparation and file counts", () => {
  const view = progressView(metrics())
  expect(view.title).toBe("Preparing · Survival")
  expect(view.detail).toBe("Step 3 of 7 · Game client")
  expect(view.task).toBe("Downloading · 1.0 KiB / 4.0 KiB · 512 B/s · 1 / 5 files")
  expect([view.value, view.max]).toEqual([1024, 4096])
})

it("keeps unknown sizes indeterminate and hides paused speeds", () => {
  const m = metrics()
  m.paused = true
  m.transfer = { received: 4096, expected: null, speed: 500 }
  const view = progressView(m)
  expect(view.title).toContain("Paused")
  expect(view.task).toContain("4.0 KiB")
  expect(view.task).not.toContain("/s")
  expect(view.value).toBeUndefined()
})

it("counts verification in files and finishes at the final preparation step", () => {
  const m = metrics()
  m.transfer = null
  m.label = "Checking file"
  const view = progressView(m)
  expect([view.value, view.max]).toEqual([1, 5])
  expect(view.task).not.toContain("/s")
  m.preparation = { completed: 7, total: 7, instance: "Survival", step: "Ready" }
  m.label = "Ready"
  m.total = 0
  expect(progressView(m)).toMatchObject({ title: "Ready · Survival", task: "", detail: "" })
})

it("limits performance presets to loaders supported by the backend", () => {
  expect(supportsPerformance("Vanilla")).toBe(false)
  expect(supportsPerformance("Forge")).toBe(false)
  expect(supportsPerformance("NeoForge")).toBe(true)
  expect(supportsPerformance("Fabric")).toBe(true)
  expect(supportsPerformance("Quilt")).toBe(true)
})

it("does not restart the timer for a repeated message", () => {
  vi.useFakeTimers()
  const { notify } = useUi.getState()
  notify(" Problem ")
  vi.advanceTimersByTime(4000)
  notify("Problem")
  expect(useUi.getState().notice).toBe("Problem")
  vi.advanceTimersByTime(2200)
  expect(useUi.getState().notice).toBe("")
})

it("removes stale alerts on navigation and when retrying", async () => {
  const { notify, go } = useUi.getState()
  notify("Problem")
  go("Home")
  expect(useUi.getState().notice).toBe("")
  notify("Problem")
  vi.mocked(invoke).mockResolvedValueOnce(null)
  await run("folder", "one")
  expect(useUi.getState().notice).toBe("")
})

it("requests a preview with only an instance ID and an explicit dry-run flag", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(null)
  await run("demoLaunch", "one", { dryRun: true })
  expect(invoke).toHaveBeenCalledExactlyOnceWith("operate", {
    request: { action: "demoLaunch", id: "one", args: { dryRun: true } },
  })
})
