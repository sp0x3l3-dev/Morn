import { profileLabel } from "../lib/profileLabel"
import { useEffect, useState, type ReactNode } from "react"
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Copy, Minus, Search, Square, Sunset, UserRound, X } from "lucide-react"
import { nativeWindow } from "../lib/desktop"
import { useDashboard } from "../lib/engine"
import { useAccounts, playerStatus } from "../lib/auth"
import { finishSaving, useUi } from "../lib/store"
import { PlayerHead } from "./Accounts"

export function TitleBar({ children }: { children?: ReactNode }) {
  const { page, open, notify, go, travel, past, future, project, detail, appearance, setLook } = useUi()
  const items = useDashboard().data?.instances ?? []
  const current = useAccounts().data?.accounts.find((person) => person.active)
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    const win = nativeWindow
    if (!win) return
    let live = true
    function sync() {
      void win?.isMaximized().then((value) => {
        if (live) setMaximized(value)
      }).catch(() => { if (live) notify("Could not read the window state.") })
    }
    sync()
    window.addEventListener("resize", sync)
    return () => { live = false; window.removeEventListener("resize", sync) }
  }, [notify])

  async function control(action: "minimize" | "toggleMaximize" | "close") {
    if (!nativeWindow) return
    try {
      if (action === "close") await finishSaving()
      await nativeWindow[action]()
    } catch {
      notify("This window action could not be completed.")
    }
  }
  const parent = page === "Detail" ? "Instances" : page
  const title = project?.title ?? items.find((i) => i.id === detail)?.name
  return (
    <header className="titlebar">
      <button className="bar-icon" title="Back (Alt+Left)" aria-label="Back"
        disabled={!past.length} onClick={() => travel(-1, items)}><ArrowLeft /></button>
      <button className="bar-icon" title="Forward (Alt+Right)" aria-label="Forward"
        disabled={!future.length} onClick={() => travel(1, items)}><ArrowRight /></button>
      <div className="crumb">
        {title ? <><button onClick={() => go(parent, undefined, useUi.getState().category)}>{parent}</button><ChevronRight size={14} /><b className="truncate">{title}</b></> : parent}
      </div>
      <div data-tauri-drag-region className="drag-space" />
      {children}
      <button className="bar-search" title="Search Morn (Ctrl+K)" aria-label="Quick commands" onClick={() => open("palette")}>
        <Search size={16} /><span>Search Morn</span><kbd>Ctrl K</kbd>
      </button>
      <button className="bar-icon warm-toggle" title="Eye comfort" aria-label="Eye comfort"
        aria-pressed={appearance.warm} onClick={() => setLook({ ...appearance, warm: !appearance.warm })}><Sunset /></button>
      <button className="account-menu" aria-label="Accounts" title={current ? playerStatus(current) : "Add a Microsoft account"}
        onClick={() => open("account")}>
        <span className="account-avatar">{current ? <PlayerHead profile={current.profile} /> : <UserRound size={16} />}</span>
        <span className={current?.signedIn?"player-badge truncate":"truncate"}>{current ? profileLabel(current.profile) : "Sign in"}</span><ChevronDown size={14} />
      </button>
      {nativeWindow && (
        <div className="window-actions" role="group" aria-label="Window actions">
          <button title="Minimize" aria-label="Minimize" onClick={() => control("minimize")}><Minus /></button>
          <button title={maximized ? "Restore" : "Maximize"} aria-label={maximized ? "Restore" : "Maximize"}
            onClick={() => control("toggleMaximize")}>{maximized ? <Copy /> : <Square />}</button>
          <button className="close" title="Close" aria-label="Close" onClick={() => control("close")}><X /></button>
        </div>
      )}
    </header>
  )
}
