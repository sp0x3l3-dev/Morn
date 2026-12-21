import { useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { NotebookPen } from "lucide-react"
import { useUi } from "../lib/store"
import { useDashboard } from "../lib/engine"
import { nativeWindow } from "../lib/desktop"

export async function showNotes(instance?: string) {
  try { await invoke("show_notes", { instance: instance ?? null }) }
  catch (e) { useUi.getState().notify(String(e)) }
}

export function Notes() {
  const id = nativeWindow?.label.slice("notes-".length) ?? "general"
  const key = "morn.notes.v1." + id
  const title = useDashboard().data?.instances.find(i => i.id === id)?.name ?? (id === "general" ? "General" : "Instance")
  const [value, write] = useState("")
  const [status, announce] = useState("Saved on this device")
  const [loaded, ready] = useState(false)
  useEffect(() => {
    try { write(localStorage.getItem(key) ?? ""); ready(true) }
    catch { announce("Local storage unavailable. Reopen Notes to try again.") }
  }, [key])
  function change(next: string) {
    write(next)
    try { localStorage.setItem(key, next); announce("Saved on this device") }
    catch { announce("Not saved. Copy your notes before closing.") }
  }
  return <section className="surface stack game-notes">
    <div className="row"><NotebookPen size={19}/><h3 className="grow truncate">{title} · Notes</h3></div>
    <textarea autoFocus disabled={!loaded} maxLength={65536} aria-label="Game notes" value={value}
      placeholder="Coordinates, builds, things to remember…" onChange={e => change(e.target.value)} />
    <small role="status">{status}</small>
  </section>
}
