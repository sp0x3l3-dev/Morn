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
