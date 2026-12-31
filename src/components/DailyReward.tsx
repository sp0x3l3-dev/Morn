import { profileLabel } from "../lib/profileLabel"
import { useEffect, useRef, useState } from "react"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"
import { useAccounts } from "../lib/auth"
import { useDashboard, useRead } from "../lib/engine"
import { useUi } from "../lib/store"
import { consumeCredit, RewardSummary } from "./DailyRewardCard"
import "../dailyReward.css"

export function DailyReward() {
  const accounts = useAccounts()
  const player = accounts.data?.accounts.find(p => p.active && p.signedIn && !p.removing)
  if (!player) return null
  // Discard an outstanding receipt as soon as its profile leaves the foreground.
  return <Receipt key={player.profile.id} account={player.profile.id} name={profileLabel(player.profile)}
    signingIn={!!accounts.data?.progress} />
}

function Receipt({ account, name, signingIn }: { account: string; name: string; signingIn: boolean }) {
  const client = useQueryClient()
  const { data } = useRead("dailyPoints", account, {}, true, true)
  const dashboard = useDashboard().data
  const modal = useUi(s => s.modal)
  const checking = useIsFetching({ queryKey: ["launcher-update"] })
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const blocked = !dashboard || !!dashboard.job || !!modal || signingIn || checking > 0

  useEffect(() => {
    if (consumeCredit(client, account, data)) setPending(true)
  }, [client, account, data])

  useEffect(() => {
    const box = dialog.current
    if (!box || !pending || blocked) return
    // Let sign-in, recovery and the startup update countdown take priority.
    const show = () => {
      if (box.open || document.hidden || document.querySelector("dialog[open]") ||
        client.isFetching({ queryKey: ["launcher-update"] })) return
      box.showModal()
    }
    const timer = window.setTimeout(show, 120)
    document.addEventListener("visibilitychange", show)
    document.addEventListener("close", show, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", show)
      document.removeEventListener("close", show, true)
      box.close()
    }
  }, [pending, blocked, client])

  if (!pending || !data) return null
  const dismiss = () => setPending(false)
  return <dialog ref={dialog} className="surface popup daily-reward" aria-labelledby="daily-title"
    onCancel={e => { e.preventDefault(); dismiss() }}>
    <div className="inside">
      <button className="dismiss tool" aria-label="Close daily reward" onClick={dismiss}><X size={16}/></button>
      <RewardSummary name={name} balance={data}/>
      <button className="primary" onClick={() => {
        dismiss()
        useUi.getState().go("Skins")
        useUi.setState({ rewardProfile: account })
      }}>View in Locker</button>
      <button className="soft" onClick={dismiss}>Got it</button>
    </div>
  </dialog>
}
