import { PlayerHead } from "./Accounts"
import { authCall, authKey, describeError, playerStatus, useAccounts } from "../lib/auth"
import { useQueryClient } from "@tanstack/react-query"
import { CreditCard, House, Layers, Search, Sun, UserRound } from "lucide-react"
import { useUi } from "../lib/store"
import { Logo } from "./Logo"

const navigation = [
  ["Home", House],
  ["Instances", Layers],
  ["Discover", Search],
  ["Skins", UserRound],
  ["Accounts", CreditCard],
  ["Settings", Sun],
] as const

export function Sidebar() {
  const page = useUi((s) => s.page)
  const go = useUi((s) => s.go)
  const logo = useUi((state) => state.appearance.logo)
  const open = useUi((state) => state.open)
  const notify = useUi((state) => state.notify)
  const { data } = useAccounts()
  const client = useQueryClient()
  const current = data?.accounts.find((player) => player.active)

  async function accountClick() {
    open("account")
    if (data?.clientId && !data.accounts.length && !data.progress && !data.issue) {
      try {
        await authCall("begin_login", {})
      } catch (error) {
        notify(describeError(error))
      } finally {
        await client.invalidateQueries({ queryKey: authKey })
      }
    }
  }

  function navigate(name: (typeof navigation)[number][0]) {
    if (name === "Accounts") open("account")
    else go(name)
  }

  return (
    <aside className="sidebar flex flex-col">
      <div className="brand flex items-center">
        <Logo logo={logo} />
        <span>Morn</span>
      </div>
      <nav className="flex flex-col" aria-label="Main navigation">
        {navigation.map(([name, Icon]) => (
          <button
            className="nav-item flex items-center"
            key={name}
            aria-current={name === (page === "Detail" ? "Instances" : page) ? "page" : undefined}
            onClick={() => navigate(name)}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            {name}
          </button>
        ))}
      </nav>
      <button className="account-card mt-auto flex items-center text-left" onClick={accountClick}>
        <span className="account-avatar shrink-0">
          {current && <PlayerHead profile={current.profile} />}
        </span>
        <span className="account-label flex min-w-0 flex-col">
          <strong>{current ? current.profile.name : "Not signed in"}</strong>
          <span>
            {current ? (
              playerStatus(current)
            ) : (
              <>
                Add a Microsoft
                <br />
                account
              </>
            )}
          </span>
        </span>
      </button>
    </aside>
  )
}
