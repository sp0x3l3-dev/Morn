import { afterEach, expect, it, vi } from "vitest"
import { invoke } from "@tauri-apps/api/core"
import { defaults } from "./home"
import { defaultLook } from "./desktop"
import { finishSaving, useUi } from "./store"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => true }))
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }))

const items = [
  { ...defaults(), id: "one", name: "Survival" },
  { ...defaults(), id: "two", name: "Creative" },
]

afterEach(async () => {
  await finishSaving()
  useUi.getState().notify("")
  useUi.setState(useUi.getInitialState(), true)
  vi.resetAllMocks()
})

it("opens the correct instance when going back or forward between shortcuts", () => {
  const { go, travel } = useUi.getState()
  go("Detail", items[0])
  go("Detail", items[1])
  travel(-1, items)
  expect(useUi.getState()).toMatchObject({ page: "Detail", detail: "one", selected: items[0] })
  travel(1, items)
  expect(useUi.getState().selected.id).toBe("two")
  go("Settings")
  travel(-1, items.slice(0, 1))
  expect(useUi.getState().detail).toBe("one")
  go("Instances")
  expect(useUi.getState().future).toHaveLength(0)
})

it("returns to a filtered project category without opening an account dialog", () => {
  const { go, travel } = useUi.getState()
  go("Discover", undefined, "shader")
  go("Settings")
  travel(-1, [])
  expect(useUi.getState()).toMatchObject({ page: "Discover", category: "shader", modal: null })
})

it("saves the last display choice after rapid changes and rolls back a failed write", async () => {
  const { setLook } = useUi.getState()
  vi.mocked(invoke).mockResolvedValue(undefined)
  setLook({ mode: "light", warm: false })
  setLook({ mode: "light", warm: true })
  await finishSaving()
  expect(invoke).toHaveBeenLastCalledWith("save_appearance", { appearance: { mode: "light", warm: true } })
  vi.mocked(invoke).mockRejectedValueOnce(new Error("full"))
  setLook(defaultLook)
  await finishSaving()
  expect(useUi.getState().appearance).toEqual({ mode: "light", warm: true })
  expect(useUi.getState().notice).toContain("Could not save")
  setLook(defaultLook)
})

it("remembers an explicit install target only on its own Discover route", () => {
  const { go, travel } = useUi.getState()
  go("Discover", items[0])
  go("Discover")
  expect(useUi.getState()).toMatchObject({ discoverTarget: "", selected: items[0] })
  travel(-1, items)
  expect(useUi.getState().discoverTarget).toBe("one")
  travel(1, items)
  expect(useUi.getState().discoverTarget).toBe("")
  travel(-1, items.slice(1))
  expect(useUi.getState().discoverTarget).toBe("")
})
