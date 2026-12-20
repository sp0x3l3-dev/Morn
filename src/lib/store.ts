import { create } from "zustand"
import { defaultLook, saveAppearance } from "./desktop"
import type { Appearance } from "./desktop"
import { defaults, type Instance } from "./home"

type Modal = "account" | "create" | "palette" | "import" | null
export type Page =
  | "Home"
  | "Instances"
  | "Discover"
  | "Skins"
  | "Settings"
  | "Detail"
  | "Downloads"
  | "Servers"
type Ui = {
  page: Page
  go: (page: Page) => void
  appearance: Appearance
  selected: Instance
  modal: Modal
  notice: string
  setLook: (next: Appearance) => void
  select: (instance: Instance) => void
  open: (dialog: Modal) => void
  notify: (message: string) => void
}

let pending = Promise.resolve()
let lastSaved = defaultLook
let latest = 0
let timeout: ReturnType<typeof setTimeout> | undefined

export const useUi = create<Ui>((set, get) => ({
  appearance: defaultLook,
  selected: defaults(),
  page: "Home",
  go: (page) => set({ page, modal: null, notice: "" }),
  modal: null,
  notice: "",
  setLook: (appearance) => {
    const revision = ++latest
    set({ appearance })
    // Serialize saves so a slow write cannot overwrite a later click.
    pending = pending.then(async () => {
      try {
        await saveAppearance(appearance)
        lastSaved = appearance
      } catch {
        if (revision === latest) {
          set({ appearance: lastSaved })
          get().notify("Could not save this look. Check folder permissions and free disk space.")
        }
      }
    })
  },
  select: (selected) => set({ selected, modal: null, notice: "" }),
  open: (modal) => set({ modal, notice: "" }),
  notify: (notice) => {
    notice = notice.trim()
    if (notice === get().notice) return
    clearTimeout(timeout)
    set({ notice })
    if (notice) timeout = setTimeout(() => set({ notice: "" }), 6200)
  },
}))

export function initializeLook(appearance: Appearance): void {
  lastSaved = appearance
  useUi.setState({ appearance })
  document.documentElement.dataset.accent = appearance.accent
  document.documentElement.dataset.logo = appearance.logo
}

export function finishSaving(): Promise<void> {
  return pending
}
