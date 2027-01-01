export const loaders = ["Vanilla", "Fabric", "Quilt", "Forge", "NeoForge"] as const
export type Instance = {
  id: string
  name: string
  loader: (typeof loaders)[number]
  loaderVersion: string
  version: string
  modCount: number
  lastPlayed: number
  pinned: boolean
  group: string
  icon: string
  java: string
  ram: number
  jvm: string
  pre: string
  post: string
  env: string
  profile: string
  quick: string
  automaticBackup: boolean
}

export function supportsPerformance(loader: Instance["loader"]): boolean {
  return loader === "Fabric" || loader === "Quilt" || loader === "NeoForge"
}

export function defaults(): Instance {
  return {
    id: "",
    name: "",
    loader: "Vanilla",
    loaderVersion: "",
    version: "1.21.11",
    modCount: 0,
    lastPlayed: 0,
    pinned: false,
    group: "",
    icon: "",
    java: "",
    ram: 0,
    jvm: "",
    pre: "",
    post: "",
    env: "",
    profile: "",
    quick: "",
    automaticBackup: true,
  }
}

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning"
  if (hour >= 12 && hour < 18) return "Good afternoon"
  return "Good evening"
}

export function describe(instance: Instance): string {
  const unit = instance.modCount === 1 ? "mod" : "mods"
  const days = Math.floor((Date.now() / 1000 - instance.lastPlayed) / 86400)
  const played = instance.lastPlayed
    ? "last played " + (days < 1 ? "today" : days === 1 ? "yesterday" : days + " days ago")
    : "never played"
  return `${instance.loader} ${instance.version}, ${instance.modCount} ${unit}, ${played}`
}

/** Match the exact, packaged Companion variants in the native launcher. */
export function supportsCompanion(instance: Instance | undefined): boolean {
  if (!instance || instance.loader !== "Fabric") return false
  const minimum = instance.version === "1.21.11" ? [0, 18, 4] :
    ["26.1", "26.1.1", "26.1.2", "26.2"].includes(instance.version) ? [0, 20, 1] :
    instance.version === "26.3" ? [0, 19, 5] : undefined
  if (!minimum) return false
  if (!instance.loaderVersion) return true
  if (!/^\d+(\.\d+)*$/.test(instance.loaderVersion)) return false
  const actual = instance.loaderVersion.split(".").map(Number)
  for (const [index, required] of minimum.entries()) {
    const installed = actual[index]
    if (installed === undefined) return false
    if (installed !== required) return installed > required
  }
  return true
}

export function companionMode(instance: Instance | undefined, signedIn: boolean,
    settings?: {companions?: string[]; companionDisabled?: string[]}) {
  if (!instance || !settings || settings.companionDisabled?.includes(instance.id)) return "off"
  if (settings.companions?.includes(instance.id)) return "manual"
  return signedIn && supportsCompanion(instance) ? "automatic" : "off"
}
