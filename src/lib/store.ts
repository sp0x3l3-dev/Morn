import { create } from "zustand"
import { applyDisplay, defaultLook, saveAppearance, type Appearance } from "./desktop"
import { defaults, type Instance } from "./home"
import type { ProjectRef } from "./engine"

type Modal = "account" | "create" | "palette" | "import" | null
export type Page = "Activity" | "Home" | "Instances" | "Discover" | "Skins" | "Settings" | "Detail" | "Downloads" | "Servers" | "Friends" | "Music"
export type Category = "mod" | "modpack" | "resourcepack" | "shader" | "datapack"
type Route = { page: Page; detail: string; category: Category; project: ProjectRef | null }
type Ui = Route & {
  appearance: Appearance
  rewardProfile: string | null
  selected: Instance
  modal: Modal
  notice: string
  past: Route[]
  future: Route[]
  go: (page: Page, instance?: Instance, category?: Category, project?: ProjectRef) => void
  travel: (delta: -1 | 1, instances: Instance[]) => void
  open: (modal: Modal) => void
  setLook: (next: Appearance) => void
  select: (instance: Instance) => void
  notify: (notice: string) => void
}

function snapshot({ page, detail, category, project }: Route): Route {
  return { page, detail, category, project }
}

let pending = Promise.resolve()
let lastSaved = defaultLook
let latest = 0
let timeout: ReturnType<typeof setTimeout> | undefined

export const useUi = create<Ui>((set, get) => ({
  rewardProfile: null, appearance: defaultLook, selected: defaults(), page: "Home", detail: "", category: "mod",
  project: null, modal: null, notice: "", past: [], future: [],
  go: (page, instance, category = "mod", project) => {
    const current = get()
    const selected = instance ?? current.selected
    const detail = page === "Detail" ? selected.id : ""
    const changed = page !== current.page || detail !== current.detail ||
      project?.project_id !== current.project?.project_id
    set({
      page, selected, detail, category, project: project ?? null, modal: null, notice: "", rewardProfile: null,
      ...(changed && { past: [...current.past.slice(-49), snapshot(current)], future: [] }),
    })
  },
  travel: (delta, instances) => {
    const state = get()
    const source = delta < 0 ? "past" : "future"
    const destination = delta < 0 ? "future" : "past"
    const stack = state[source].slice()
    while (stack.length) {
      const next = stack.pop()
      if (!next) break
      const item = instances.find((i) => i.id === next.detail)
      if (next.page === "Detail" && !item) continue
      set({ ...next, selected: item ?? state.selected, modal: null, notice: "", rewardProfile: null,
        [source]: stack, [destination]: [...state[destination], snapshot(state)] })
      return
    }
    set({ [source]: [] })
  },
  open: (modal) => set({ modal, notice: "" }),
  setLook: (appearance) => {
    const revision = ++latest
    set({ appearance })
    pending = pending.then(async () => {
      try {
        await saveAppearance(appearance)
        lastSaved = appearance
      } catch {
        if (revision === latest) {
          set({ appearance: lastSaved })
          get().notify("Could not save display settings. Check folder permissions and free space.")
        }
      }
    })
  },
  select: (selected) => set({ selected, modal: null, notice: "" }),
  notify: (notice) => {
    notice = notice.trim()
    if (notice && notice === get().notice) return
    clearTimeout(timeout)
    set({ notice })
    if (notice) timeout = setTimeout(() => set({ notice: "" }), 6200)
  },
}))

export function initializeLook(appearance: Appearance): void {
  lastSaved = appearance
  useUi.setState({ appearance })
  applyDisplay(appearance)
}

export function finishSaving(): Promise<void> {
  return pending
}
