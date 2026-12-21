import { afterEach, describe, expect, it, vi } from "vitest"
import { describe as instanceDescription, greeting, defaults } from "./home"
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
