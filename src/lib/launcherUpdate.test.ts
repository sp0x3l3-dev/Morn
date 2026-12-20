import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { checkLauncher } from "./launcherUpdate"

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
