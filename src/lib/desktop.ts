import { invoke, isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"

export type Appearance = { mode: "dark" | "light"; warm: boolean }
export const defaultLook: Appearance = { mode: "dark", warm: false }

export function applyDisplay({ mode, warm }: Appearance) {
  document.documentElement.dataset.mode = mode
  document.documentElement.dataset.warm = String(warm)
}

if(typeof document!=="undefined"){
  try{document.documentElement.dataset.hideBadge=String(localStorage.getItem("morn.hideLauncherBadge")==="true")}
  catch{/* Storage unavailable. Keep the default for this window. */}
}

export const nativeWindow = isTauri() ? getCurrentWindow() : null

type Commands = {
  read_appearance: { input: Record<string, never>; output: Appearance | null }
  save_appearance: { input: { appearance: Appearance }; output: void }
}

function call<K extends keyof Commands>(
  command: K,
  input: Commands[K]["input"],
): Promise<Commands[K]["output"]> {
  return invoke<Commands[K]["output"]>(command, input)
}

export function validAppearance(value: unknown): value is Appearance {
  return typeof value === "object" && value !== null &&
    Object.keys(value).length === 2 &&
    "mode" in value && (value.mode === "dark" || value.mode === "light") &&
    "warm" in value && typeof value.warm === "boolean"
}

const storageKey = "morn.display.v2"

export async function readAppearance(): Promise<Appearance> {
  const result: unknown = nativeWindow
    ? await call("read_appearance", {})
    : JSON.parse(localStorage.getItem(storageKey) ?? "null")
  if (result === null) return defaultLook
  if (!validAppearance(result)) throw new Error("Invalid saved appearance")
  return result
}

export async function saveAppearance(appearance: Appearance): Promise<void> {
  if (nativeWindow) {
    await call("save_appearance", { appearance })
  } else {
    localStorage.setItem(storageKey, JSON.stringify(appearance))
  }
}
