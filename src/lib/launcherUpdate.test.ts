import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { checkLauncher, countdownStep, startupTarget } from "./launcherUpdate"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

it("never starts installation during a background check", async () => {
  vi.mocked(invoke).mockResolvedValueOnce("0.9.2")
  expect(await checkLauncher()).toBe("0.9.2")
  expect(invoke).toHaveBeenCalledExactlyOnceWith("check_update", { expected: null })
})

it("confirms only the version shown in the update dialog", async () => {
  await checkLauncher("0.9.2")
  expect(invoke).toHaveBeenLastCalledWith("check_update", { expected: "0.9.2" })
})

it("offers automatic updates only at an uninterrupted, idle startup", () => {
  const v = "0.9.36"
  expect(startupTarget(v, 800, true, false, false)).toBe(v)
  expect(startupTarget(undefined, 800, true, false, false)).toBeNull()
  expect(startupTarget(v, 30000, true, false, false)).toBeNull()
  expect(startupTarget(v, 800, false, false, false)).toBeNull()
  expect(startupTarget(v, 800, true, true, false)).toBeNull()
  expect(startupTarget(v, 800, true, false, true)).toBeNull()
})

it("cancels a countdown if the version changes or the launcher becomes busy", () => {
  const target = "0.9.36"
  expect(countdownStep(target, target, 2, true)).toBe(1)
  expect(countdownStep(target, target, 1, true)).toBe(0)
  expect(countdownStep(target, target, 1, false)).toBeNull()
  expect(countdownStep(target, undefined, 1, true)).toBeNull()
  expect(countdownStep(target, "0.9.37", 1, true)).toBeNull()
})
