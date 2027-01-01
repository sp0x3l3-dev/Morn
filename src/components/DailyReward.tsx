import { useEffect, useRef, useState } from "react"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"
import { useAccounts } from "../lib/auth"
import { useDashboard, useRead, type CreatorBalance } from "../lib/engine"
import { useUi } from "../lib/store"
import { consumeCredit, RewardSummary } from "./DailyRewardCard"
import "../dailyReward.css"

export function DailyReward() {
  const accounts = useAccounts()
  const player = accounts.data?.accounts.find(p => p.active && p.signedIn && !p.removing)
  if (!player) return null
  // Discard an outstanding receipt as soon as its profile leaves the foreground.
  return <Receipt key={player.profile.id} account={player.profile.id} name={player.profile.name}
    signingIn={!!accounts.data?.progress} />
}

function Receipt({ account, name, signingIn }: { account: string; name: string; signingIn: boolean }) {
  const client = useQueryClient()
  const { data } = useRead("dailyPoints", account, {}, true, true)
  const dashboard = useDashboard().data
  const modal = useUi(s => s.modal)
  const checking = useIsFetching({ queryKey: ["launcher-update"] })
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState<CreatorBalance>()
  const blocked = !dashboard || !!dashboard.job || !!modal || signingIn || checking > 0

  useEffect(() => {
    if (!data || !consumeCredit(client, account, data)) return
    // The popup may wait behind the updater or a game. Preserve the receipt
    // while subsequent reads refresh the cached balance.
    setPending(old => {
      if (!old) return data
      const coins = (old.gift?.coins ?? 0) + (data.gift?.coins ?? 0)
      const newYear = (old.gift?.newYear ?? 0) + (data.gift?.newYear ?? 0)
      const cards = [...(old.gift?.cards ?? []), ...(data.gift?.cards ?? [])]
      const removed = (old.removed ?? 0) + (data.removed ?? 0)
      return { ...data, removed, credited: !!(old.credited || data.credited), ...(coins ? { gift: { coins, newYear, cards } } : {}) }
    })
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
  const dismiss = () => setPending(undefined)
  return <dialog ref={dialog} className={"surface popup daily-reward" + (pending.gift ? " gift-receipt" : "")} aria-labelledby="daily-title"
    onCancel={e => { e.preventDefault(); dismiss() }}>
    <div className="inside">
      <button className="dismiss tool" aria-label="Close reward" onClick={dismiss}><X size={16}/></button>
      <RewardSummary name={name} balance={{ ...pending, points: data.points, owned: data.owned }}/>
      <button className="primary" onClick={() => {
        dismiss()
        useUi.getState().go("Skins")
        useUi.setState({ rewardProfile: account })
      }}>View in Locker</button>
      <button className="soft" onClick={dismiss}>Got it</button>
    </div>
  </dialog>
}
