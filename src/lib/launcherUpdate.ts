import { invoke } from "@tauri-apps/api/core"
import { useQuery } from "@tanstack/react-query"

export type UpdateProgress = { received: number; total: number | null; installing: boolean }

export function checkLauncher(expected: string | null = null) {
  return invoke<string>("check_update", { expected })
}

export function useLauncherUpdate(enabled: boolean) {
  return useQuery({
    queryKey: ["launcher-update"],
    queryFn: () => checkLauncher(),
    enabled,
    staleTime: 30 * 60 * 1000,
    refetchInterval: 4 * 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    networkMode: "always",
  })
}

export const autoUpdateKey = "morn.autoUpdateOnStartup"

export function autoUpdateEnabled() {
  try {
    return localStorage.getItem(autoUpdateKey) !== "off"
  } catch {
    return false
  }
}

// A periodic check must never initiate a restart mid-session.
export function startupTarget(version: string | undefined, elapsed: number, enabled: boolean,
  interrupted: boolean, blocked: boolean) {
  return enabled && !interrupted && !blocked && elapsed < 30000 && version ? version : null
}

export function countdownStep(target: string, current: string | undefined, remaining: number,
  canInstall: boolean) {
  if (current !== target || !canInstall) return null
  return Math.max(0, remaining - 1)
}
