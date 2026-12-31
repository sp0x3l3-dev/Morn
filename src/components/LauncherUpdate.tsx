import { useEffect, useRef, useState } from "react"
import { listen } from "@tauri-apps/api/event"
import { type Dashboard, useDashboard } from "../lib/engine"
import { finishSaving } from "../lib/store"
import { formatBytes } from "../lib/progress"
import { autoUpdateEnabled, autoUpdateKey, countdownStep, startupTarget, checkLauncher, useLauncherUpdate, type UpdateProgress } from "../lib/launcherUpdate"

const showUpdate = "morn-show-update"

export function UpdateIndicator() {
  const { data: version, isError, isFetching } = useLauncherUpdate(true)
  const { data } = useDashboard()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [progress, setProgress] = useState<UpdateProgress>()

  const blocked = !data || Boolean(data.job || data.queue.length)
  const attempted = useRef(false)
  const [countdown, setCountdown] = useState<{ target: string; remaining: number } | null>(null)

  useEffect(() => {
    const cancelStartup = () => { attempted.current = true }
    window.addEventListener("pointerdown", cancelStartup, true)
    window.addEventListener("keydown", cancelStartup, true)
    const open = () => {
      cancelStartup()
      setCountdown(null)
      setError("")
      dialog.current?.showModal()
    }
    window.addEventListener(showUpdate, open)
    return () => {
      window.removeEventListener("pointerdown", cancelStartup, true)
      window.removeEventListener("keydown", cancelStartup, true)
      window.removeEventListener(showUpdate, open)
    }
  }, [])

  useEffect(() => {
    if (attempted.current || isFetching) return
    attempted.current = true
    const target = startupTarget(version, performance.now(), autoUpdateEnabled(),
      isError || document.hidden || !!document.querySelector("dialog[open]"), blocked)
    if (target && dialog.current) {
      dialog.current.showModal()
      setCountdown({ target, remaining: 10 })
    }
  }, [blocked, version, isError, isFetching])

  useEffect(() => {
    if (!countdown) return
    const box = dialog.current
    const cancel = () => { setCountdown(null) }
    const timer = window.setTimeout(() => {
      const remaining = countdownStep(countdown.target, version, countdown.remaining,
        !blocked && !busy && !isFetching && !isError && !!box?.open && !document.hidden && autoUpdateEnabled())
      if (remaining === null) return cancel()
      if (remaining === 0) {
        cancel()
        void install(countdown.target)
      } else {
        setCountdown({ target: countdown.target, remaining })
      }
    }, 1000)
    document.addEventListener("visibilitychange", cancel)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", cancel)
    }
  }, [countdown, version, blocked, busy, isFetching, isError])

  if (!version && !busy) return null

  async function install(target: string) {
    if (blocked || busy || !target) return
    setCountdown(null)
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
        onCancel={(event) => { if (busy) event.preventDefault(); else setCountdown(null) }}
        onClose={() => setCountdown(null)}
      >
        <div className="inside stack">
          <h2 id="update-title">Update Morn to {version}</h2>
          <p>
            Morn will verify the download and restart. Your instances, worlds and settings stay in place.
            Save any unfinished changes first.
          </p>
          {countdown && <p role="status">Automatic update starts in {countdown.remaining} seconds. Choose Later to skip this launch.</p>}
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
            <button className="primary" disabled={blocked || busy || !version} onClick={() => version && void install(version)}>
              {busy ? "Updating Morn" : "Update and restart"}
            </button>
            <button className="soft" disabled={busy} onClick={() => { setCountdown(null); dialog.current?.close() }}>Later</button>
          </div>
        </div>
      </dialog>
    </>
  )
}

export function LauncherUpdate({ data }: { data: Dashboard }) {
  const query = useLauncherUpdate(data.updater)
  const [automatic, setAutomatic] = useState(autoUpdateEnabled)
  const [saveError, setSaveError] = useState(false)
  return (
    <>
      <h3>Morn · {data.launcherVersion}</h3>
      {!data.updater ? <p>In-app updates are available in published builds.</p> : (
        <>
          <label className="row">
            <input type="checkbox" checked={automatic} onChange={event => {
              const enabled = event.currentTarget.checked
              try {
                localStorage.setItem(autoUpdateKey, enabled ? "on" : "off")
                setAutomatic(enabled)
                setSaveError(false)
              } catch { setSaveError(true) }
            }}/>
            Automatically install signed updates when Morn starts
          </label>
          {saveError && <small role="alert">Unable to save the update preference on this device.</small>}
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
