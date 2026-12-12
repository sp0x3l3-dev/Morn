import { afterEach, describe, expect, it, vi } from "vitest"
import { describe as instanceDescription, greeting, defaults } from "./home"
import { defaultLook, looks, readAppearance, saveAppearance, validAppearance } from "./desktop"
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

  it("accepts exactly the nine logo and accent combinations", () => {
    for (const logo of looks) {
      for (const accent of looks) expect(validAppearance({ logo, accent })).toBe(true)
    }
    expect(validAppearance({ logo: "hot", accent: "purple" })).toBe(false)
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
    const saved = { logo: "blush", accent: "rose" } as const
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
