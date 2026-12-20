import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Copy,
  LoaderCircle,
  LogOut,
  Plus,
  RefreshCw,
  X,
} from "lucide-react"
import { authCall, authKey, describeError, playerStatus, problems, stages, useAccounts } from "../lib/auth"
import type { Player, Profile, Prompt } from "../lib/auth"
import { nativeWindow } from "../lib/desktop"
import { useUi } from "../lib/store"

export function PlayerHead({ profile }: { profile: Profile }) {
  return profile.head ? (
    <img className="player-head" src={profile.head} alt="" draggable={false} />
  ) : (
    <span className="head-letter" aria-hidden="true">
      {profile.name.charAt(0).toUpperCase()}
    </span>
  )
}

function Warning({ text }: { text: string }) {
  return (
    <div className="account-error" role="alert">
      <CircleAlert size={16} />
      <span>{text}</span>
    </div>
  )
}

function Verification({ prompt, openPage }: { prompt: Prompt; openPage: () => void }) {
  const [time, setTime] = useState(() => Math.floor(Date.now() / 1000))
  const [copy, setCopy] = useState<"none" | "done" | "failed">("none")
  const remaining = Math.max(0, prompt.expiresAt - time)
  const countdown = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0")
  useEffect(() => {
    const timer = window.setInterval(() => setTime(Math.floor(Date.now() / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (copy === "none") return
    const timer = window.setTimeout(() => setCopy("none"), 3000)
    return () => window.clearTimeout(timer)
  }, [copy])

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(prompt.userCode)
      setCopy("done")
    } catch {
      setCopy("failed")
    }
  }

  if (!remaining) return <Warning text={problems.expired} />
  return (
    <>
      <p>Enter this code on the Microsoft page. Use the personal account that owns Minecraft.</p>
      <div className="device-code">
        <code>{prompt.userCode}</code>
        <button
          type="button"
          className="account-icon"
          onClick={copyCode}
          aria-label={copy === "done" ? "Copied" : "Copy code"}
        >
          {copy === "done" ? <Check size={17} /> : <Copy size={16} />}
        </button>
      </div>
      <div className="verification-row">
        <span className="verification-uri">{prompt.verificationUri}</span>
        <span>{countdown}</span>
      </div>
      {copy === "failed" && <p>Select the code and copy it manually.</p>}
      <button className="account-primary" onClick={openPage}>
        Open Microsoft sign-in <ArrowUpRight size={16} />
      </button>
      <p className="device-safety">
        Check that Microsoft names the app you registered. Never share the code or enter a code sent by
        someone else.
      </p>
    </>
  )
}

type Confirmation = { all: true } | { all: false; player: Player }

function AccountRow({
  player,
  busy,
  run,
  confirm,
}: {
  player: Player
  busy: boolean
  run: (action: () => Promise<void>) => Promise<void>
  confirm: (item: Confirmation) => void
}) {
  const accountId = player.profile.id
  const name = player.profile.name
  const available = !busy && !player.removing && !player.refreshing
  return (
    <li className="player">
      <div className="player-line">
        <div className="account-avatar">
          <PlayerHead profile={player.profile} />
        </div>
        <div className="player-info">
          <strong>{name}</strong>
          <span>{playerStatus(player)}</span>
        </div>
        {player.active ? (
          <span className="active-player">Active</span>
        ) : (
          !player.removing &&
          !player.needsLogin && (
            <button
              className="account-small"
              disabled={!available}
              onClick={() => run(() => authCall("select_account", { accountId }))}
            >
              Use
            </button>
          )
        )}
        {!player.removing && !player.needsLogin && (
          <button
            className="account-icon"
            disabled={!available}
            aria-label={`Refresh ${name}`}
            title="Refresh"
            onClick={() => run(() => authCall("refresh_account", { accountId }))}
          >
            <RefreshCw size={15} className={player.refreshing ? "auth-spin" : ""} />
          </button>
        )}
        <button
          className="account-icon"
          disabled={busy}
          aria-label={`Sign out ${name}`}
          title="Sign out"
          onClick={() => confirm({ all: false, player })}
        >
          <LogOut size={15} />
        </button>
      </div>
      {player.removing ? (
        <Warning text="Unlock the credential store and retry sign-out to finish removing this account." />
      ) : (
        player.issue && <Warning text={problems[player.issue]} />
      )}
      {player.needsLogin && !player.removing && (
        <button
          className="account-small"
          disabled={busy}
          onClick={() => run(() => authCall("begin_login", {}))}
        >
          Sign in again
        </button>
      )}
    </li>
  )
}

export function Accounts() {
  const query = useAccounts()
  const client = useQueryClient()
  const open = useUi((state) => state.open)
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [issue, setIssue] = useState("")
  const notice = useUi((state) => state.notice)
  const [editing, setEditing] = useState(false)
  const [clientId, setClientId] = useState("")
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const data = query.data
  const progress = data?.progress
  const needsSetup = Boolean(data && (!data.clientId || editing))

  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])

  async function run(action: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setIssue("")
    try {
      await action()
    } catch (error) {
      setIssue(describeError(error))
    } finally {
      await client.invalidateQueries({ queryKey: authKey })
      setPending(false)
    }
  }

  async function dismiss() {
    if (pending || progress?.stage === "saving") return
    if (nativeWindow && (progress || data?.issue)) {
      try {
        await authCall("cancel_login", {})
        await client.invalidateQueries({ queryKey: authKey })
      } catch (error) {
        setIssue(describeError(error))
        return
      }
    }
    open(null)
  }

  const title = confirm
    ? "Sign out"
    : needsSetup
      ? "Connect Morn"
      : progress
        ? "Microsoft sign-in"
        : "Accounts"
  return (
    <dialog
      className="accounts-dialog"
      ref={dialog}
      aria-labelledby="accounts-heading"
      onCancel={(event) => {
        event.preventDefault()
        void dismiss()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) void dismiss()
      }}
    >
      <div className="accounts-body">
        <button
          className="dismiss grid place-items-center"
          aria-label="Close accounts"
          disabled={pending || progress?.stage === "saving"}
          onClick={dismiss}
        >
          <X size={16} />
        </button>
        <h2 id="accounts-heading">{title}</h2>
        {!nativeWindow ? (
          <p>
            Open Morn using the desktop app to sign in. The web preview has no access to the system
            credential manager.
          </p>
        ) : query.isError ? (
          <>
            <Warning text={describeError(query.error)} />
            <button className="account-secondary" onClick={() => query.refetch()}>
              Retry
            </button>
          </>
        ) : !data ? (
          <p>Reading local accounts</p>
        ) : confirm ? (
          <>
            <p>
              {confirm.all ? "Remove all saved accounts" : `Remove ${confirm.player.profile.name}`} from
              Morn on this device? This deletes the saved sign-in credentials. Your instances and worlds
              stay here.
            </p>
            <button
              className="account-primary"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  if (confirm.all) await authCall("logout_all", {})
                  else await authCall("logout_account", { accountId: confirm.player.profile.id })
                  setConfirm(null)
                })
              }
            >
              {confirm.all ? "Sign out all accounts" : "Sign out"}
            </button>
            <button
              className="account-secondary"
              disabled={pending}
              onClick={() => {
                setConfirm(null)
                setIssue("")
              }}
            >
              Cancel
            </button>
          </>
        ) : needsSetup ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void run(async () => {
                await authCall("configure_client", { clientId: clientId.trim() })
                setClientId("")
                setEditing(false)
              })
            }}
          >
            <p>
              Set up this build with the public ID of your Microsoft Entra app registration. Never enter a
              password, client secret or token.
            </p>
            <label htmlFor="client-id">Application (client) ID</label>
            <input
              type="text"
              id="client-id"
              autoComplete="off"
              spellCheck={false}
              value={clientId}
              required
              maxLength={40}
              onChange={(e) => setClientId(e.target.value)}
            />
            <button className="account-primary" disabled={pending || !clientId.trim()}>
              Save client ID
            </button>
            {editing && (
              <button type="button" className="account-secondary" onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
          </form>
        ) : progress ? (
          <>
            <div className="auth-stage" role="status">
              <LoaderCircle size={15} className="auth-spin" />
              {stages[progress.stage]}
            </div>
            {progress.prompt && (
              <Verification
                prompt={progress.prompt}
                openPage={() => run(() => authCall("open_login_page", {}))}
              />
            )}
            {progress.stage !== "saving" && (
              <button
                className="account-secondary"
                disabled={pending}
                onClick={() => run(() => authCall("cancel_login", {}))}
              >
                Cancel sign-in
              </button>
            )}
          </>
        ) : (
          <>
            {data.accounts.length === 0 ? (
              <p>
                Sign in with the Microsoft account that owns Minecraft: Java Edition. You’ll finish in your
                browser.
              </p>
            ) : (
              <ul className="players">
                {data.accounts.map((player) => (
                  <AccountRow
                    key={player.profile.id}
                    player={player}
                    run={run}
                    busy={pending}
                    confirm={setConfirm}
                  />
                ))}
              </ul>
            )}
            <button
              className="account-primary"
              disabled={pending}
              onClick={() => run(() => authCall("begin_login", {}))}
            >
              <Plus size={16} /> Add a Microsoft account
            </button>
            {data.accounts.length > 1 && (
              <button
                className="account-secondary"
                disabled={pending}
                onClick={() => setConfirm({ all: true })}
              >
                Sign out all
              </button>
            )}
            {!data.fixedClient && data.accounts.length === 0 && (
              <button
                className="account-secondary"
                onClick={() => {
                  setEditing(true)
                  setClientId(data.clientId ?? "")
                }}
              >
                Edit client ID
              </button>
            )}
          </>
        )}
        {!query.isError && (issue || data?.issue || notice) && (
          <Warning text={issue || (data?.issue ? problems[data.issue] : notice)} />
        )}
      </div>
    </dialog>
  )
}
