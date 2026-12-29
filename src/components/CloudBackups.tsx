import { useState } from "react"
import { CloudUpload, CloudDownload } from "lucide-react"
import { useAccounts } from "../lib/auth"
import { run, useRead, type Dashboard } from "../lib/engine"
import { useUi } from "../lib/store"

function useProfileBackup(poll = false) {
  const accounts = useAccounts()
  const player = accounts.data?.accounts.find(p => p.active && p.signedIn)
  const id = player?.profile.id ?? ""
  const query = useRead("cloudStatus", id, {}, Boolean(id), poll)
  return { id, query }
}

const permission = "Automatically save all local instances, including archived instances, worlds, mods, settings, and their files to your OneDrive, then restore missing instances on future installations when you sign in with this profile? Instance files can contain private information and executable mods or launch scripts. Only enable this with a private OneDrive account you control."

export function InstanceRecovery({ data }: { data: Dashboard }) {
  const { id, query } = useProfileBackup(true)
  const [working, setWorking] = useState(false)
  const go = useUi(s => s.go)
  const cloud = query.data
  const busy = working || Boolean(data.job || data.queue.length)
  async function choose(enabled: boolean) {
    if (enabled && !window.confirm(permission)) return
    setWorking(true)
    try {
      await run("cloudEnable", id, { enabled })
      await query.refetch()
    } finally {
      setWorking(false)
    }
  }
  if (!id || !cloud?.available) return null
  if (cloud.phase === "recovering") return <section className="box row wrap">
    <CloudDownload />
    <div className="grow"><b>Recovering your instances</b><p>Morn will restore your newest OneDrive backup automatically when it is available. Existing instances will not be overwritten.</p></div>
    <button className="soft" onClick={() => go("Settings")}>Recovery settings</button>
  </section>
  if (cloud.phase !== "unset") return null
  return <section className="box row wrap">
    <CloudUpload/>
    <div className="grow"><b>Protect your Minecraft instances</b><p>Enable automatic private OneDrive backup and recovery once. Morn will handle future copies and restore missing instances after a reinstall.</p></div>
    <button className="soft" disabled={busy} onClick={() => void choose(false)}>Not now</button>
    <button className="primary" disabled={busy} onClick={() => void choose(true)}>Enable automatic recovery</button>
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
    if (value && !window.confirm(permission)) return
    setWorking(true)
    try {
      if (await run("cloudEnable", id, { enabled: value }) !== undefined) {
        await query.refetch()
        notify(value ? "Automatic backup and recovery enabled." : "Automatic backup and recovery disabled.")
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
        <p>Once enabled, Morn backs up instances in the background after changes, after Minecraft closes, and daily while Morn is running — including in the tray. A new installation signed into this Minecraft profile and the same OneDrive restores missing instances automatically. Keep OneDrive syncing before reinstalling Windows; two recent generations are kept. Existing instances are never overwritten.</p>
        <label className="check"><input type="checkbox" checked={cloud.enabled} disabled={busy} onChange={e => void enable(e.target.checked)} />Enable automatic full-instance backup and recovery for this Minecraft profile</label>
        <button className="primary" disabled={busy || cloud.phase !== "enabled" || !count} onClick={() => void backup()}><CloudUpload size={18}/>Back up {count} instances now</button>
        {cloud.phase === "recovering" && <p>Waiting for the latest backup to become available. Morn will restore it automatically before creating new backups.</p>}
        <h3>Recovery points</h3>
        {!cloud.snapshots.length && <p>No backup found yet. Morn will create it automatically once enabled and there are instances.</p>}
        {cloud.snapshots.map(s => <div className="row wrap" key={s.name}>
          <span className="grow">{new Date(s.created * 1000).toLocaleString()}</span>
          <button className="soft" disabled={busy} onClick={() => void restore(s.name)}><CloudDownload size={16}/>Restore missing instances</button>
        </div>)}
      </>}
      {!cloud?.available && cloud?.enabled && <button className="soft" disabled={busy} onClick={() => void enable(false)}>Disable automatic backup and recovery</button>}
      <button className="soft" disabled={query.isFetching || working} onClick={() => void query.refetch()}>Refresh backup list</button>
    </>}
  </section>
}
