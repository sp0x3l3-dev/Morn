import type { CardDesign, EventGift } from "./giftCards"
import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { defaults, type Instance } from "./home"
import { useAccounts } from "./auth"
import { useUi } from "./store"
import type { Metrics } from "./progress"

export type Config = {
  root: string
  java: string
  jvm: string
  ram: number
  language: string
  proxy: string
  discord: boolean
  notifications: boolean
  reduced: boolean
  tray: boolean
  backups: number
  servers: string[]
}
export type DemoPreview = {
  version: string
  main: string
  java: number
  javaPresent: boolean
  clientVerified: boolean
  memory: number
  flag: "--demo"
}
export type GameSession = { instance: string; key: string; stopping: boolean }
export type Dashboard = {
  game?: GameSession | null
  instances: Instance[]
  archived: Pick<Instance, "id" | "name" | "loader" | "version">[]
  root: string
  settings: Config
  queue: [string, string][]
  job: [string, Metrics] | null
  companions?: string[]
  companionDisabled?: string[]
  launcherVersion: string
  updater: boolean
  discordConfigured: boolean
  support: boolean
  history: { time: number; label: string; result: string }[]
}
export type Hit = {
  project_id: string
  title: string
  description: string
  author: string
  icon_url: string | null
  downloads: number
  project_type: string
}
export type ProjectRef = Pick<Hit, "project_id" | "project_type" | "title"> & Partial<Hit>
export type Project = {
  icon_url: string | null
  downloads: number
  id: string
  title: string
  body: string
  description: string
  project_type: string
  gallery: { url: string; title: string | null }[]
  releases: {
    id: string
    name: string
    version_number: string
    version_type: string
    loaders: string[]
    game_versions: string[]
    changelog: string | null
  }[]
}
export type CreatorBalance = {
  points: number; daily: number; cost: number; id: string; owned: boolean; credited?: boolean
  gift?: { coins: number; newYear: number; cards?: EventGift[] }
  removed?: number
}
export type CustomCloak = { id: string; name: string; image: string }
export type PetModel = { fps: number; parts: { name: string; light: boolean; data: string; faces: string; track: string }[] }
export type Outfit = { customId:string; name:string; description:string; price:number; back:boolean; boxes:number[][] }
export type LiveItem = CustomCloak & { creator: boolean; model: PetModel | null }
export type CloakCollection = { shopOwned?: string[]; shopEquipped?: string | null; liveCape: string | null; livePet: string | null; items: CustomCloak[]; equipped: string | null; creatorEquipped: boolean; catEquipped: boolean }
export type Skin = { id: string; name: string; image: string; variant: "slim" | "classic"; tags: string }
type FileList = { files: { path: string; project: string | null; version: string | null; locked: boolean }[]; warnings: string[] }
type Worlds = { worlds: string[]; backups: { key: string; world: string; time: number }[] }
type Empty = Record<string, never>
type OnePath = { path: string }
export type Finding = { title: string; line: string; fix: string }
export type GraphicsPlan = {
  restore: boolean
  changes: { key: "particles" | "renderDistance" | "entityShadows" | "renderClouds"; from: string; to: string }[]
}
export const blankServer = {
  name:"My local server", software:"Vanilla", version:"", port:25565, ram:2048, players:10,
  difficulty:"normal", mode:"survival", motd:"A Morn server", seed:"", pvp:true, whitelist:false,
  flight:false, view:10, simulation:8, spawnProtection:16, backup:true, interval:0,
  task:"save-all", message:"", accepted:false,
}
export type HostConfig = typeof blankServer
export type HostStats = { state:string; heap:number; disk:number; players:string[]; lines:string[]; started:number; next:number }
export type Host = { id:string; config:HostConfig; stats:HostStats }
export type HostWorld = { instance:string; name:string; label:string }
export type HostHit = { project_id:string; title:string; description:string; author:string }
export type HostData = {
  list:Host[]; create:string; worlds:HostWorld[]; backups:string[]; files:string[]; read:string; search:HostHit[]; install:number
  start:null; stop:null; restart:null; command:null; save:null; eula:null; folder:null; archive:null; restore:null
  reset:null; backup:null; import:null; toggle:null; write:null
}
export type HostAction = keyof HostData
export type HostInput = Partial<{config:HostConfig; line:string; instance:string; name:string; backup:string; path:string; text:string; project:string; query:string}>
export function callHost<K extends HostAction>(id:string, op:K, args:HostInput={}) {
  return call("host",id,{op,...args}) as Promise<HostData[K]>
}

export type Fit = {
  gear: number[]
  wheel: number[]
  banner?: boolean
  pins?: (string|null)[]
}
export type CloudState = { available: boolean; enabled: boolean; phase: "unset" | "disabled" | "recovering" | "enabled"; folder?: string; snapshots: { name: string; created: number }[] }
export type CoinMode = "give" | "remove" | "undo" | "everyone"
export type GiftChoice = { id: string; coins: number }
export type GiftHistory = { name: string; uuid: string; choices: GiftChoice[] }
export type Gift = {
  name: string; uuid: string; coins: number; receipt: string
  mode: CoinMode; original: string | null; card?: CardDesign
}
export type Delivery = "queued" | "uncertain" | "browser" | "published" | "waiting"
type GiftRequest = { step: "history"; name: string }
  | ({ step: "review" } & Omit<Gift, "uuid" | "receipt">)
  | ({ step: "send" | "browser"; confirmed: true; confirmEveryone?: boolean } & Gift)
  | ({ step: "status" } & Gift)

type Queries = {
  cloudStatus: [Empty, CloudState]
  dailyPoints: [Empty, CreatorBalance]
  liveCosmetics: [Empty, { items: LiveItem[]; offline: boolean; outfits: Outfit[] }]
  customCloaks: [Empty, CloakCollection]
  companionStatus: [Empty, boolean]
  locker: [Empty, Fit]
  activity: [Empty, { enabled: boolean; sessions: import("./activity").Session[] }]
  graphics: [Empty, GraphicsPlan]
  dashboard: [Empty, Dashboard]
  artwork: [{ kind: "sunset" | "grove" | "grass" | "dirt" | `scene-${number}-${"left" | "right"}` | `release-${string}` }, string]
  versions: [Empty, { id: string; type: string }[]]
  loaders: [{ loader: string; version: string }, string[]]
  search: [
    {
      query: string
      kind: string
      version: string
      loader: string
      sort: string
      category: string
      offset: number
    },
    { hits: Hit[]; total_hits: number },
  ]
  project: [{ project: string }, Project]
  content: [Empty, FileList]
  installedMods: [Empty, Record<string, { version: string; locked: boolean; disabled: boolean }>]
  projectIcons: [Empty, Record<string, string>]
  worlds: [Empty, Worlds]
  updates: [Empty, string[][]]
  logs: [Empty, { log: string; crash: string; hints: Finding[] }]
  skins: [Empty, Skin[]]
  skinTexture: [
    { kind: "skin" | "cape"; texture: string; revision: string },
    { image: string; variant: Skin["variant"] | null },
  ]
  ping: [{ server: string }, { ms: number; online: number; max: number; motd: string }]
}
type Results = Queries & {
  ownerGift: [GiftRequest, GiftHistory | Gift | { status: Delivery }]
  cloudEnable: [{ enabled: boolean }, null]
  unlockVidavCape: [Empty, CreatorBalance]
  importCloak: [{ name: string }, CloakCollection]
  equipCloak: [{ cloak: string | null } | { cat: boolean } | { pet: string | null } | { purchase: string; quoted: number } | { shop: string | null }, CloakCollection]
  deleteCloak: [{ cloak: string }, CloakCollection]
  cloudBackup: [Empty, { count: number; created: number }]
  cloudRestore: [{ file: string }, { restored: number; skipped: number }]
  saveLocker: [Fit & {account:string}, Fit]
  host: [HostInput & { op: HostAction }, HostData[HostAction]]
  setActivity: [{ enabled: boolean } | { clear: true }, null]
  create: [Instance, string]
  edit: [Instance, string]
  archive: [Empty, null]
  unarchive: [Empty, null]
  delete: [Empty, null]
  clone: [Empty, string]
  icon: [Empty, null]
  folder: [Empty, null]
  launch: [{ quick?: string }, null]
  offlineLaunch: [{ quick?: string }, null]
  demoLaunch: [{ dryRun: boolean }, DemoPreview | null]
  prepare: [Empty, { java: number; version: string; main: string }]
  settings: [Config, null]
  moveFolder: [Empty, string]
  install: [{ project: string; version: string; world: string }, number]
  installPack: [{ project: string; version: string }, string]
  importOptifine: [{ version: string; loader: "Forge" | "NeoForge"; loaderVersion: string }, string]
  toggle: [OnePath, null]
  lock: [OnePath, null]
  remove: [OnePath, null]
  update: [{ syncMods?: boolean }, number]
  rollback: [Empty, null]
  performance: [{ mode: string }, number]
  tuneGraphics: [GraphicsPlan, number]
  export: [Empty, boolean]
  import: [{ mode: string; version: string }, string]
  share: [Empty, string]
  receive: [{ code: string }, string]
  backup: [{ world: string }, null]
  restore: [{ key: string }, null]
  setCompanion: [{ disable: boolean }, number]
  skinDesign: [{ name: string; image: string; original: string; variant: Skin["variant"]; extended: boolean }, string]
  skinFile: [{ name: string; tags: string; variant: string }, string]
  skinFind: [{ name: string; tags: string }, string]
  skinApply: [{ skin: string; account: string }, null]
  skinDelete: [{ skin: string }, null]
  cape: [{ account: string; cape: string | null }, null]
  saveSkin: [{ skin: string; name: string; tags: string }, null]
}
type Op = keyof Results
type OptionalArgs = { [K in Op]: Results[K][0] extends Empty ? K : never }[Op]
function call<K extends Op>(action: K, id: string, args: Results[K][0]) {
  return invoke<Results[K][1]>("operate", { request: { action, id, args } })
}
// Gift errors stay with the receipt inside Accounts, including uncertain writes.
export function ownerGift(id: string, args: GiftRequest) {
  return call("ownerGift", id, args)
}
export function run<K extends OptionalArgs>(action: K, id: string): Promise<Results[K][1] | undefined>
export function run<K extends Op>(
  action: K,
  id: string,
  args: Results[K][0],
): Promise<Results[K][1] | undefined>
export async function run<K extends Op>(action: K, id: string, args: Results[K][0] | Empty = {}) {
  useUi.getState().notify("")
  try {
    const result = await call(action, id, args as Results[K][0])
    if (
      ["create", "edit", "clone", "receive", "import", "installPack", "importOptifine"].includes(action) &&
      typeof result === "string"
    ) {
      const dashboard = await call("dashboard", "", {})
      const found = dashboard.instances.find((i) => i.id === result)
      if (found) useUi.setState({ selected: found })
    }
    return result
  } catch (e) {
    useUi.getState().notify(String(e))
    return undefined
  }
}
export function useRead<K extends keyof Queries>(
  action: K,
  id: string,
  args: Results[K][0],
  enabled = true,
  poll = false,
) {
  return useQuery<Results[K][1]>({
    queryKey: ["morn", action, id, args],
    queryFn: () => call(action, id, args),
    enabled,
    networkMode: "always",
    retry: false,
    staleTime: action === "dashboard" ? 2000 : 15000,
    refetchInterval: poll && action === "liveCosmetics" ? 300_000
      : poll && action === "dailyPoints" ? () => Math.min(300_000, 86_400_000 - (Date.now() % 86_400_000) + 1000)
      : poll && action === "cloudStatus" ? 30000 : poll && action === "dashboard" ? (q) => {
      const dashboard = q.state.data as Dashboard | undefined
      if (dashboard?.game?.stopping || (useUi.getState().launching && !dashboard?.game)) return 1200
      const job = dashboard?.job
      return job && job[1].label !== "Playing" ? 1800 : 30000
    } : false,
  })
}
export function useArtwork(kind: Queries["artwork"][0]["kind"], enabled = true) {
  return useQuery({
    queryKey: ["minecraft-artwork", kind],
    queryFn: () => call("artwork", "", { kind }),
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    networkMode: "always",
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  }).data
}
export function useDashboard() {
  return useRead("dashboard", "", {})
}
export function offlineSupported(i: Pick<Instance, "loader" | "version">) {
  const match = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(i.version)
  return i.loader === "Vanilla" && !!match &&
    ((Number(match[1]) === 1 && Number(match[2]) >= 21) || Number(match[1]) === 26)
}
// Mark the instance before the first native progress event. The dashboard
// supplies the authoritative launch key and survives a webview reload.
export async function launchGame(action: "launch" | "offlineLaunch", id: string, quick?: string) {
  const ui = useUi.getState()
  if (ui.launching) return
  useUi.setState({ launching: id })
  try {
    await run(action, id, quick === undefined ? {} : { quick })
  } finally {
    useUi.setState({ launching: "" })
  }
}

export function useOfflinePlay() {
  const { data } = useAccounts()
  const ready = !!data?.accounts.some(p => p.active && p.offlineReady)
  return {
    ready,
    play(i: Instance, quick?: string) {
      const ui = useUi.getState()
      if (!offlineSupported(i)) {
        ui.notify("Offline singleplayer requires a modern Vanilla instance.")
        return
      }
      if (!ready) {
        ui.notify("Connect and verify Minecraft ownership once to cache a session for offline play.")
        return
      }
      if (quick && !quick.startsWith("world:")) {
        ui.notify("Offline play only supports singleplayer worlds.")
        return
      }
      ui.select(i)
      void launchGame("offlineLaunch", i.id, quick)
    }
  }
}
export function usePlay() {
  const { data } = useAccounts()
  const offline = useOfflinePlay()
  return (i: Instance, quick?: string) => {
    const ui = useUi.getState()
    ui.select(i)
    if (!data?.accounts.some((p) => p.active && p.signedIn)) {
      if (offline.ready && offlineSupported(i) && (!quick || quick.startsWith("world:"))) {
        offline.play(i, quick)
        return
      }
      ui.open("account")
      return
    }
    void launchGame("launch", i.id, quick)
  }
}
export function useEvents() {
  const client = useQueryClient()
  const play = usePlay()
  useRead("liveCosmetics", "", {}, true, true)
  // Only this app-wide observer polls. Other screens share the query cache.
  const { data } = useRead("dashboard", "", {}, true, true)
  const selected = useUi((s) => s.selected)
  useEffect(() => {
    if (!data) return
    const found =
      data.instances.find((i) => i.id === selected.id) ??
      data.instances.reduce<Instance | undefined>(
        (a, b) => (!a || a.lastPlayed < b.lastPlayed ? b : a),
        undefined,
      )
    if (found && found !== selected) useUi.setState({ selected: found })
    if (!found && selected.id) useUi.setState({ selected: defaults() })
    document.documentElement.dataset.reduced = String(data.settings.reduced)
    document.documentElement.lang = data.settings.language
  }, [data, selected])
  useEffect(() => {
    const subscriptions = [
      listen("morn-session-error", () => useUi.getState().notify("Couldn’t save this session. Check the free space on your drive.")),
      listen("morn-notes-unavailable", () => useUi.getState().notify("Ctrl+Shift+N is busy. Open Notes from the game progress bar.")),
      listen<string>("morn-backup-error", ({ payload }) => useUi.getState().notify(payload)),
      listen<number>("morn-recovery-complete", ({ payload }) => useUi.getState().notify(`Restored ${payload} instance${payload === 1 ? "" : "s"} from OneDrive.`)),
      listen("morn-activity", () => {
        void client.invalidateQueries({ queryKey: ["morn", "dashboard"] })
      }),
      listen<string>("morn-game-start", ({ payload }) => {
        void client.invalidateQueries({ queryKey: ["morn", "dashboard"] })
        void client.invalidateQueries({ queryKey: ["morn", "logs", payload] })
      }),
      listen("morn-state", () => {
        void client.invalidateQueries({ queryKey: ["morn"] })
      }),
      listen<Metrics>("morn-progress", ({ payload }) => {
        client.setQueryData<Dashboard>(["morn", "dashboard", "", {}], (old) =>
          old?.job?.[0] === payload.key
            ? Object.assign({}, old, { job: [payload.key, payload] as [string, Metrics] })
            : old,
        )
      }),
    ]
    return () => {
      subscriptions.forEach(async (task) => {
        ;(await task.catch(() => undefined))?.()
      })
    }
  }, [client])
  useEffect(() => {
    const event = listen<string>("tray-play", ({ payload }) => {
      const i = data?.instances.find((item) => item.id === payload)
      if (i) play(i)
    })
    return () => {
      void event.then((remove) => remove()).catch(() => undefined)
    }
  }, [data, play])
}
