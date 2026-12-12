import { invoke, isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"

export const looks = ["rose", "hot", "blush"] as const
export type Look = (typeof looks)[number]
export type Appearance = { accent: Look; logo: Look }
export const defaultLook: Appearance = { accent: "hot", logo: "hot" }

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

function isLook(value: unknown): value is Look {
  return looks.some((look) => look === value)
}

export function validAppearance(value: unknown): value is Appearance {
  return (
    typeof value === "object" &&
    value !== null &&
    "accent" in value &&
    isLook(value.accent) &&
    "logo" in value &&
    isLook(value.logo)
  )
}

const storageKey = "morn.home.look.v1"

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
