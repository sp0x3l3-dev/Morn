import { useEffect, useRef, useState } from "react"
import { listen } from "@tauri-apps/api/event"
import { type Dashboard, useDashboard } from "../lib/engine"
import { finishSaving } from "../lib/store"
import { formatBytes } from "../lib/progress"
import { checkLauncher, useLauncherUpdate, type UpdateProgress } from "../lib/launcherUpdate"

const showUpdate = "morn-show-update"

export function UpdateIndicator() {
  const { data: version } = useLauncherUpdate(true)
  const { data } = useDashboard()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [progress, setProgress] = useState<UpdateProgress>()

  useEffect(() => {
    const open = () => {
      setError("")
      dialog.current?.showModal()
    }
    window.addEventListener(showUpdate, open)
    return () => window.removeEventListener(showUpdate, open)
  }, [])

  if (!version) return null
  const blocked = !data || Boolean(data.job || data.queue.length)

  async function install(target: string) {
    if (blocked || busy) return
    setBusy(true)
    setError("")
    setProgress(undefined)
    let stop: (() => void) | undefined
    try {
      stop = await listen<UpdateProgress>("morn-update", ({ payload }) => setProgress(payload))
      await finishSaving()
      await checkLauncher(target)
    } catch (e) {
      setError(String(e))
    } finally {
      stop?.()
      setBusy(false)
      setProgress(undefined)
    }
  }

  return (
    <>
      <button className="update-indicator" onClick={() => window.dispatchEvent(new Event(showUpdate))}>
        Update available
      </button>
      <dialog
        ref={dialog}
        className="surface popup update-dialog"
        aria-labelledby="update-title"
        onCancel={(event) => { if (busy) event.preventDefault() }}
      >
        <div className="inside stack">
          <h2 id="update-title">Update Morn to {version}</h2>
          <p>
            Morn will verify the download and restart. Your instances, worlds and settings stay in place.
            Save any unfinished changes first.
          </p>
          {blocked && !busy && <p>Close Minecraft and wait for other launcher tasks to finish.</p>}
          {busy && (
            <div role="status">
              <small>
                {progress?.installing ? "Installing update" : progress
                  ? "Downloading " + formatBytes(progress.received) +
                    (progress.total ? " of " + formatBytes(progress.total) : "")
                  : "Checking the update"}
              </small>
              <progress aria-label="Morn update" max={progress?.total || 1}
                value={progress?.total && !progress.installing ? progress.received : undefined} />
            </div>
          )}
          {error && <p className="warning" role="alert">{error}</p>}
          <div className="row wrap">
            <button className="primary" disabled={blocked || busy} onClick={() => void install(version)}>
              {busy ? "Updating Morn" : "Update and restart"}
            </button>
            <button className="soft" disabled={busy} onClick={() => dialog.current?.close()}>Later</button>
          </div>
        </div>
      </dialog>
    </>
  )
}

export function LauncherUpdate({ data }: { data: Dashboard }) {
  const query = useLauncherUpdate(data.updater)
  return (
    <>
      <h3>Morn · {data.launcherVersion}</h3>
      {!data.updater ? <p>In-app updates are available in published builds.</p> : (
        <>
          <p aria-live="polite">
            {query.isFetching ? "Checking for updates" : query.isError ? String(query.error)
              : query.data ? "Morn " + query.data + " is available." : "Morn is up to date."}
          </p>
          <div className="row wrap">
            {query.data && !query.isError && (
              <button className="primary" disabled={query.isFetching}
                onClick={() => window.dispatchEvent(new Event(showUpdate))}>Update Morn</button>
            )}
            <button className="soft" disabled={query.isFetching} onClick={() => void query.refetch()}>
              Check for updates
            </button>
          </div>
        </>
      )}
    </>
  )
}
