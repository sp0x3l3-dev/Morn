import { afterEach, describe, expect, it, vi } from "vitest"
import { describe as instanceDescription, greeting, defaults, supportsCompanion, companionMode } from "./home"
import { defaultLook, readAppearance, saveAppearance, validAppearance } from "./desktop"
import { invoke } from "@tauri-apps/api/core"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => true }))
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }))

afterEach(() => {
  vi.resetAllMocks()
})

describe("Home", () => {
  it.each([
    [0, "Good evening"],
    [4, "Good evening"],
    [5, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [17, "Good afternoon"],
    [18, "Good evening"],
    [23, "Good evening"],
  ] as const)("chooses the greeting at %i:00", (hour, expected) => {
    expect(greeting(hour)).toBe(expected)
  })

  it("matches the last-played instance", () => {
    expect(
      instanceDescription(
        Object.assign(defaults(), {
          loader: "Fabric" as const,
          modCount: 14,
          lastPlayed: Date.now() / 1000 - 90000,
        }),
      ),
    ).toBe("Fabric 1.21.11, 14 mods, last played yesterday")
  })

  it("accepts dark and light with optional warmth, never a brand override", () => {
    for (const mode of ["dark", "light"]) {
      for (const warm of [true, false]) expect(validAppearance({ mode, warm })).toBe(true)
    }
    expect(validAppearance({ mode: "blue", warm: false })).toBe(false)
    expect(validAppearance({ mode: "light", warm: "false" })).toBe(false)
    expect(validAppearance({ mode: "dark", warm: false, logo: "rose" })).toBe(false)
    expect(validAppearance({ logo: "hot", accent: "blush" })).toBe(false)
    expect(validAppearance(null)).toBe(false)
  })
})

describe("Tauri request and response shapes", () => {
  it("handles the first startup", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(null)
    expect(await readAppearance()).toEqual(defaultLook)
    expect(invoke).toHaveBeenCalledWith("read_appearance", {})
  })

  it("reads and saves typed settings", async () => {
    const saved = { mode: "light", warm: true } as const
    vi.mocked(invoke).mockResolvedValueOnce(saved)
    expect(await readAppearance()).toEqual(saved)
    await saveAppearance(saved)
    expect(invoke).toHaveBeenLastCalledWith("save_appearance", { appearance: saved })
  })

  it("rejects corrupt database values", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ accent: "bad" })
    await expect(readAppearance()).rejects.toThrow("Invalid saved appearance")
  })
})


describe("Morn Companion compatibility", () => {
  it("defaults on at sign-in for existing and new Fabric instances, preserving explicit choices", () => {
    const fabric = { ...defaults(), id:"a", loader:"Fabric" as const, version:"26.3" }
    expect(companionMode(fabric, false, {})).toBe("off")
    expect(companionMode(fabric, true, {})).toBe("automatic")
    const saved = {companions:["b"], companionDisabled:["a"]}
    expect(companionMode(fabric, true, saved)).toBe("off")
    expect(companionMode({...fabric,id:"b"}, true, saved)).toBe("manual")
    expect(companionMode({...fabric,id:"new"}, true, saved)).toBe("automatic")
    expect(companionMode(defaults(), true, {})).toBe("off")
    expect(companionMode({...fabric, version:"26.4"}, true, {})).toBe("off")
  })

  it("supports only the matching tested Fabric variants", () => {
    const fabric = { ...defaults(), loader: "Fabric" as const, loaderVersion: "0.20.1" }
    for (const version of ["1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3"]) expect(supportsCompanion({...fabric, version})).toBe(true)
    for (const version of ["26.4", "26.4.1", "1.21.10", "1.21.8", "26.2-pre1"]) {
      expect(supportsCompanion({...fabric, version})).toBe(false)
    }
    expect(supportsCompanion({...fabric, version:"1.21.11", loaderVersion:"0.18.3"})).toBe(false)
    expect(supportsCompanion({...fabric, version:"1.21.11", loaderVersion:"0.18.4"})).toBe(true)
    expect(supportsCompanion({...fabric, version:"1.21.11", loader:"Vanilla"})).toBe(false)
    expect(supportsCompanion({...fabric, version:"26.2", loaderVersion:"0.19.5"})).toBe(false)
    expect(supportsCompanion({...fabric, version:"26.3", loaderVersion:"0.19.5"})).toBe(true)
    expect(supportsCompanion({...fabric, version:"26.2", loader:"Vanilla"})).toBe(false)
  })
})
