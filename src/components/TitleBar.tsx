import { useEffect, useState, type ReactNode } from "react"
import { Copy, Download, Minus, Square, X } from "lucide-react"
import { run } from "../lib/engine"
import { nativeWindow } from "../lib/desktop"
import { finishSaving, useUi } from "../lib/store"

export function TitleBar({ children }: { children?: ReactNode }) {
  const instance = useUi((state) => state.selected)
  const notify = useUi((state) => state.notify)
  const [maximized, setMaximized] = useState(false)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    const appWindow = nativeWindow
    if (!appWindow) return
    let live = true
    const sync = () => {
      void appWindow
        .isMaximized()
        .then((value) => {
          if (live) setMaximized(value)
        })
        .catch(() => {
          if (live) notify("Could not read the window state.")
        })
    }
    sync()
    window.addEventListener("resize", sync)
    return () => {
      live = false
      window.removeEventListener("resize", sync)
    }
  }, [notify])

  async function handleExport() {
    if (exporting) return
    setExporting(true)
    try {
      if (await run("export", instance.id)) notify(`${instance.name} exported as .mrpack.`)
    } catch (error) {
      notify(typeof error === "string" ? error : "The modpack could not be saved.")
    } finally {
      setExporting(false)
    }
  }

  async function control(action: "minimize" | "toggleMaximize" | "close") {
    if (!nativeWindow) return
    try {
      if (action === "close") await finishSaving()
      await nativeWindow[action]()
    } catch {
      notify("This window action could not be completed.")
    }
  }

  return (
    <header className="titlebar flex items-center">
      <div data-tauri-drag-region className="h-full grow" />
      {children}
      <div className="window-actions flex h-full items-center" role="group" aria-label="Window actions">
        {nativeWindow && (
          <>
            <button
              className="window-button"
              title="Minimize"
              aria-label="Minimize"
              onClick={() => control("minimize")}
            >
              <Minus size={14} />
            </button>
            <button
              className="window-button"
              title={maximized ? "Restore" : "Maximize"}
              aria-label={maximized ? "Restore" : "Maximize"}
              onClick={() => control("toggleMaximize")}
            >
              {maximized ? <Copy size={13} /> : <Square size={12} />}
            </button>
          </>
        )}
        <button
          className="export-button inline-flex items-center justify-center"
          title={instance.id ? `Export ${instance.name} as a Modrinth pack` : "Select an instance to export"}
          disabled={exporting || !instance.id}
          onClick={handleExport}
        >
          <Download size={14} strokeWidth={1.8} /> Export
        </button>
        {nativeWindow && (
          <button
            className="window-button close"
            title="Close"
            aria-label="Close"
            onClick={() => control("close")}
          >
            <X size={15} />
          </button>
        )}
      </div>
    </header>
  )
}
