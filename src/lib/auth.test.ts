import { readFileSync } from "node:fs"
import { invoke } from "@tauri-apps/api/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { authCall, describeError, playerStatus, problems, stages } from "./auth"
import { isMornOwner, profileLabel } from "./profileLabel"
import type { AuthState, Player } from "./auth"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => true }))
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }))
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }))

afterEach(() => vi.resetAllMocks())

function rust(path: string): string {
  return readFileSync(new URL("../../src-tauri/src/" + path, import.meta.url), "utf8")
}

function variants(name: string): string[] {
  const block = rust("auth/types.rs")
    .split("pub enum " + name + " {")[1]
    ?.split("}")[0]
  if (!block) throw new Error("Missing Rust enum " + name)
  return block
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => item.charAt(0).toLowerCase() + item.slice(1))
    .sort()
}

const accountId = "6fa3457e410649c09f6a59076484bdc2"
const clientId = "82c106ec-5136-4bd6-a28a-39edad87f9b5"

function player(fields: Partial<Player>): Player {
  return Object.assign(
    {
      active: true,
      signedIn: false,
      refreshing: false,
      needsLogin: false,
      removing: false,
      issue: null,
      profile: { id: accountId, name: "Fixture", head: null, skins: [], capes: [] },
    },
    fields,
  )
}

describe("Desktop account contract", () => {
  it("defines a message for every serialized Rust stage and failure", () => {
    expect(Object.keys(problems).sort()).toEqual(variants("Issue"))
    expect(Object.keys(stages).sort()).toEqual(variants("Stage"))
  })

  it("uses registered Rust commands and camelCase argument names", async () => {
    const view: AuthState = {
      clientId,
      fixedClient: false,
      progress: null,
      issue: null,
      accounts: [player({})],
    }
    vi.mocked(invoke).mockResolvedValueOnce(view)
    expect(await authCall("auth_state", {})).toEqual(view)
    await authCall("begin_login", {})
    await authCall("open_login_page", {})
    await authCall("cancel_login", {})
    await authCall("select_account", { accountId })
    await authCall("refresh_account", { accountId })
    await authCall("logout_account", { accountId })
    await authCall("logout_all", {})

    const backend = rust("auth/mod.rs")
    const registered = Array.from(rust("lib.rs").matchAll(/^\s*auth::(\w+),?\s*$/gm), (m) => m[1])
    const calls = vi.mocked(invoke).mock.calls
    expect(calls.map(([name]) => name).sort()).toEqual(registered.sort())
    for (const [name, args] of calls) {
      const signature = backend.split("pub async fn " + name + "(")[1]?.split(")")[0]
      expect(signature).toBeDefined()
      const fields = Array.from((signature ?? "").matchAll(/(\w+): String/g), (m) =>
        (m[1] ?? "").replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      )
      expect(Object.keys(args ?? {})).toEqual(fields)
    }
  })

  it("does not display raw errors or inherited JavaScript keys", () => {
    const generic = describeError(null)
    expect(describeError("constructor")).toBe(generic)
    expect(describeError("unexpected raw server message")).toBe(generic)
    expect(describeError(new Error("internal service message"))).toBe(generic)
    expect(describeError("registration")).toBe(problems.registration)
    expect(describeError("ownership")).not.toBe(problems.registration)
  })
})

describe("Morn profile labels", () => {
  it("uses the same owner UUID as the backend and keeps the Java name intact", () => {
    const id = "ee9f25a8443d46ab893e7906168659fe"
    expect(rust("auth/store.rs")).toContain('const OWNER: &str = "' + id + '"')
    const profile = Object.freeze({ id, name: "_sp0x3l_" })
    expect(profileLabel(profile)).toBe("Sp0x3I")
    expect(profile.name).toBe("_sp0x3l_")
    expect(profileLabel({ id: "EE9F25A8-443D-46AB-893E-7906168659FE", name: "Renamed" })).toBe("Sp0x3I")
  })

  it("leaves other accounts alone, including names that look like the owner", () => {
    for (const name of ["_sp0x3l_", "Sp0x3I", "Sp0x3l", "Fixture"]) {
      expect(profileLabel({ id: accountId, name })).toBe(name)
      expect(isMornOwner(name)).toBe(false)
    }
    expect(isMornOwner("ee9f25a8443d46ab893e7906168659fe-")).toBe(false)
  })
})

describe("Account status", () => {
  it("distinguishes valid offline sessions from cached profiles", () => {
    expect(playerStatus(player({ signedIn: true, issue: "network" }))).toBe("Offline")
    expect(playerStatus(player({ issue: "network" }))).toBe("Reconnect")
    expect(playerStatus(player({}))).toBe("Session inactive")
    expect(playerStatus(player({ signedIn: true }))).toBe("Signed in")
  })

  it("prioritizes removal and reauthentication over a previous session", () => {
    expect(playerStatus(player({ removing: true, needsLogin: true }))).toBe("Removal pending")
    expect(playerStatus(player({ needsLogin: true, issue: "reauthenticate" }))).toBe("Sign in again")
    expect(playerStatus(player({ refreshing: true, signedIn: true }))).toBe("Refreshing")
  })
})
