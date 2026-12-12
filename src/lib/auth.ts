import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { nativeWindow } from "./desktop"

export const problems = {
  configuration: "Enter your Entra Application (client) ID. It must be a valid UUID.",
  lockedClient:
    "Sign out all accounts and finish any pending removal before changing the client ID. A built-in ID cannot be changed here.",
  busy: "A sign-in is already in progress.",
  storage: "Morn could not read or save account settings. Check your local data folder and free space.",
  vault:
    "Morn could not access the system credential store. Unlock it and retry. On Linux, start a Secret Service keyring.",
  network: "The sign-in service could not be reached. Check your connection and system clock.",
  service: "The sign-in service is temporarily unavailable. Try again later.",
  rateLimited: "The service is limiting requests. Wait a few minutes before trying again.",
  invalidResponse: "The sign-in service returned an unexpected response. Check for a Morn update.",
  unauthorizedClient:
    "Check the Application (client) ID, personal account support and Allow public client flows in Microsoft Entra.",
  scope:
    "Microsoft did not grant the required access. Check XboxLive.signin and offline_access, then sign in again.",
  denied: "Microsoft sign-in was declined. Start again when you are ready.",
  expired: "This code has expired. Start sign-in again for a new code.",
  reauthenticate: "The saved session has expired or was revoked. Sign in again.",
  noXbox: "This account needs an Xbox profile. Sign in at xbox.com to create one, then retry.",
  child:
    "The account needs a Microsoft Family organizer. Ask the organizer to check Xbox permissions and consent.",
  region: "Xbox services are unavailable in the region registered for this account. Contact Xbox Support.",
  age: "Xbox requires age verification. Complete the requested checks with Xbox before retrying.",
  suspended: "Xbox reports an enforcement restriction. Check your Xbox enforcement history.",
  xbox: "Xbox declined the account exchange. Check the Xbox profile and service status.",
  registration:
    "Minecraft rejected this app registration. Confirm the client ID and the Java Edition API review with Mojang.",
  minecraft: "Minecraft services declined access. Check the service status, account and app registration.",
  ownership:
    "Minecraft did not confirm Java Edition access. Check the account that owns Java Edition and any subscription in the official launcher.",
  profile:
    "No Java profile was found. Set up a Java username in the official Minecraft launcher and retry.",
  wrongPlayer: "The player identities did not match. Sign in again with the intended Microsoft account.",
  browser: "Morn could not open the browser. Type the Microsoft address shown above into your browser.",
  cancelled: "Sign-in was cancelled.",
} as const

export const stages = {
  connecting: "Requesting a code from Microsoft",
  waiting: "Waiting for Microsoft",
  xboxLive: "Signing in to Xbox Live",
  xsts: "Authorizing Xbox services",
  minecraft: "Connecting to Minecraft",
  ownership: "Checking Java Edition access",
  profile: "Loading your Minecraft profile",
  saving: "Saving your account securely",
} as const

export type Issue = keyof typeof problems
export type Stage = keyof typeof stages
export type Prompt = { userCode: string; verificationUri: string; expiresAt: number }
type Texture = {
  id: string
  active: boolean
  url: string
  alias: string | null
  variant: string | null
}
export type Profile = {
  id: string
  name: string
  skins: Texture[]
  capes: Texture[]
  head: string | null
}
export type Player = {
  active: boolean
  signedIn: boolean
  refreshing: boolean
  needsLogin: boolean
  removing: boolean
  profile: Profile
  issue: Issue | null
}
export type AuthState = {
  clientId: string | null
  fixedClient: boolean
  accounts: Player[]
  issue: Issue | null
  progress: { stage: Stage; prompt: Prompt | null } | null
}

type AuthCommands = {
  auth_state: [Record<string, never>, AuthState]
  configure_client: [{ clientId: string }, void]
  begin_login: [Record<string, never>, void]
  cancel_login: [Record<string, never>, void]
  open_login_page: [Record<string, never>, void]
  select_account: [{ accountId: string }, void]
  refresh_account: [{ accountId: string }, void]
  logout_account: [{ accountId: string }, void]
  logout_all: [Record<string, never>, void]
}

export function authCall<K extends keyof AuthCommands>(
  command: K,
  args: AuthCommands[K][0],
): Promise<AuthCommands[K][1]> {
  if (!nativeWindow) return Promise.reject("configuration")
  return invoke<AuthCommands[K][1]>(command, args)
}

export function describeError(error: unknown): string {
  if (typeof error === "string" && Object.hasOwn(problems, error)) return problems[error as Issue]
  return "Morn could not finish that action. Restart the desktop app and try again."
}

export function playerStatus(player: Player): string {
  if (player.removing) return "Removal pending"
  if (player.refreshing) return "Refreshing"
  if (player.needsLogin) return "Sign in again"
  if (player.issue === "network") return player.signedIn ? "Offline" : "Reconnect"
  if (player.issue && !player.signedIn) return "Check account"
  return player.signedIn ? "Signed in" : "Session inactive"
}

export const authKey = ["accounts"] as const

export function useAccounts() {
  return useQuery({
    queryKey: authKey,
    queryFn: () => authCall("auth_state", {}),
    enabled: Boolean(nativeWindow),
    retry: false,
    networkMode: "always",
    staleTime: 1500,
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.progress || state.data?.accounts.some((p) => p.refreshing) ? 1200 : 30000,
  })
}

export function useAccountEvents() {
  const client = useQueryClient()
  useEffect(() => {
    if (!nativeWindow) return
    const subscription = listen("auth-changed", () => {
      void client.invalidateQueries({ queryKey: authKey })
    }).catch(() => undefined)
    return () => {
      void subscription.then((off) => off?.()).catch(() => undefined)
    }
  }, [client])
}
