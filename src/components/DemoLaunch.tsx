import { useState } from "react"
import { useAccounts } from "../lib/auth"
import { run, type DemoPreview } from "../lib/engine"
import type { Instance } from "../lib/home"

export function DemoLaunch({ instance }: { instance: Instance }) {
  const { data } = useAccounts()
  const signedIn = data?.accounts.some((account) => account.active && account.signedIn)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<DemoPreview>()
  async function demo(dryRun: boolean) {
    if (busy) return
    if (!dryRun && (!signedIn || !window.confirm(
      "Launch the official demo in a temporary folder? The demo world will be deleted when Minecraft closes.",
    ))) return
    setPreview(undefined)
    setBusy(true)
    try {
      const result = await run("demoLaunch", instance.id, { dryRun })
      if (result) setPreview(result)
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="box">
      <summary>DEV ONLY · Vanilla demo</summary>
      <p>
        Dry run checks local files without starting Java or signing in. Launch uses a verified
        account and managed Java in a temporary world. Custom arguments, hooks and Quick Play are off.
      </p>
      <div className="row">
        <button className="soft" disabled={busy} onClick={() => void demo(true)}>Dry run</button>
        <button className="soft" disabled={busy || !signedIn} onClick={() => void demo(false)}>
          Launch demo
        </button>
      </div>
      {!signedIn && <small>Sign in with an account that owns Java Edition to launch.</small>}
      {preview && (
        <div role="status">
          <p>Minecraft {preview.version} · Java {preview.java} {preview.javaPresent ? "found" : "missing"} · {preview.memory} MB</p>
          <p>Game client {preview.clientVerified ? "verified" : "missing or corrupt"}</p>
          <code>{preview.main} {preview.flag}</code>
        </div>
      )}
    </details>
  )
}
