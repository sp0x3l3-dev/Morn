import { useEffect, useRef, useState } from "react"
import { CloudUpload, CloudDownload } from "lucide-react"
import { useAccounts } from "../lib/auth"
import { run, useRead, type Dashboard } from "../lib/engine"
import { useUi } from "../lib/store"

function useProfileBackup() {
  const accounts = useAccounts()
  const player = accounts.data?.accounts.find(p => p.active && p.signedIn)
  const id = player?.profile.id ?? ""
  const query = useRead("cloudStatus", id, {}, Boolean(id))
  return { id, query }
}

export function InstanceRecovery({ data }: { data: Dashboard }) {
  const { id, query } = useProfileBackup()
  const go = useUi(s => s.go)
  const last = useRef({ id: "", attempt: 0, played: false })
  const busy = Boolean(data.job || data.queue.length)
  const snapshots = query.data?.snapshots ?? []
  const count = data.instances.length + data.archived.length
  useEffect(() => {
    if (last.current.id !== id) last.current = { id, attempt: 0, played: false }
    if (data.job?.[1].label === "Playing") last.current.played = true
    if (!id || busy || !count || !query.data?.available || !query.data.enabled || query.isFetching) return
    const time = Date.now()
    const due = !snapshots.length || time - snapshots[0]!.created * 1000 > 86400000
    if ((!due && !last.current.played) || time - last.current.attempt < 300000) return
    last.current.attempt = time
    last.current.played = false
    void run("cloudBackup", id).then(() => query.refetch())
  }, [id, busy, count, data.job, query.data, query.isFetching, snapshots, query])
  if (!id || count || !snapshots.length || !query.data?.available) return null
  return <section className="box row wrap">
    <CloudDownload />
    <div className="grow"><b>Your instance backup is available</b><p>Restore your previous Morn library from OneDrive in Settings → Launcher.</p></div>
    <button className="primary" onClick={() => go("Settings")}>Open Settings → Launcher</button>
  </section>
}

export function CloudBackups({ data }: { data: Dashboard }) {
  const { id, query } = useProfileBackup()
  const notify = useUi(s => s.notify)
  const [working, setWorking] = useState(false)
  const busy = working || Boolean(data.job || data.queue.length)
  const cloud = query.data
  const count = data.instances.length + data.archived.length
  async function enable(value: boolean) {
    if (value && !await confirm("Back up all instances on this computer, including archived ones, mods, worlds, settings and their files, to your OneDrive folder? Instance files may contain private information. Only enable this on a private OneDrive account you control.")) return
    setWorking(true)
    try {
      if (await run("cloudEnable", id, { enabled: value }) !== undefined) {
        await query.refetch()
        notify(value ? "Instance backups enabled." : "Automatic instance backups disabled.")
      }
    } finally { setWorking(false) }
  }
  async function backup() {
    setWorking(true)
    try {
      const result = await run("cloudBackup", id)
      if (result) notify(`Saved ${result.count} instances to OneDrive. Check that OneDrive finishes syncing.`)
      await query.refetch()
    } finally { setWorking(false) }
  }
  async function restore(file: string) {
    if (!await confirm("Restore all missing instances from this trusted backup? Existing instances will not be overwritten. Only restore your own backups: mods and launch scripts can execute code when played.")) return
    setWorking(true)
    try {
      const result = await run("cloudRestore", id, { file })
      if (result) notify(`Restored ${result.restored} instances; ${result.skipped} already exist.`)
      await query.refetch()
    } finally { setWorking(false) }
  }
  return <section className="box stack">
    <h2>Instance backup & recovery</h2>
    <p>Save the entire local instance library, including worlds, configs, mods, resource packs, shaders and instance settings. Backups stay in your OneDrive, not on Morn servers.</p>
    {!id ? <p>Sign in to your Minecraft account to enable or discover backups.</p> : <>
      {query.isPending && <p>Checking OneDrive…</p>}
      {query.isError && <p role="alert">{String(query.error)}</p>}
      {cloud && !cloud.available && <p>Set up OneDrive on Windows using your original OneDrive account, then refresh. Morn sign-in alone does not sync files.</p>}
      {cloud?.available && <>
        <small className="select-text break-all">{cloud.folder}</small>
        <p>Automatic copies run after Minecraft closes or once a day while Morn is open. Keep OneDrive running, check available cloud storage and wait for sync before reinstalling Windows. Two recent generations are kept. Existing instances are never replaced during restore.</p>
        <label className="check"><input type="checkbox" checked={cloud.enabled} disabled={busy} onChange={e => void enable(e.target.checked)} />Enable automatic full-instance backups for this Minecraft profile</label>
        <button className="primary" disabled={busy || !cloud.enabled || !count} onClick={() => void backup()}><CloudUpload size={18}/>Back up {count} instances now</button>
        <h3>Recovery points</h3>
        {!cloud.snapshots.length && <p>No backup found. Enable backups and make a first copy.</p>}
        {cloud.snapshots.map(s => <div className="row wrap" key={s.name}>
          <span className="grow">{new Date(s.created * 1000).toLocaleString()}</span>
          <button className="soft" disabled={busy} onClick={() => void restore(s.name)}><CloudDownload size={16}/>Restore missing instances</button>
        </div>)}
      </>}
      {!cloud?.available && cloud?.enabled && <button className="soft" disabled={busy} onClick={() => void enable(false)}>Disable automatic backups</button>}
      <button className="soft" disabled={query.isFetching || working} onClick={() => void query.refetch()}>Refresh backup list</button>
    </>}
  </section>
}
