import { Play, Square } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { useDashboard, usePlay, type GameSession } from "../lib/engine"
import type { Instance } from "../lib/home"
import { useUi } from "../lib/store"

export function useGameBusy() {
  const launching = useUi(s => s.launching)
  const game = useDashboard().data?.game
  return !!(game || launching)
}

// Never use the current download key. A game may be waiting behind a backup
// or another operation, and the launch key expires before its own backup.
export async function stopGame(instance: Instance, game: GameSession) {
  if (game.instance !== instance.id || game.stopping || useUi.getState().stopping) return
  useUi.setState({ stopping: game.key })
  try {
    const confirmed = await window.confirm(
      `Stop ${instance.name}? If Minecraft has opened, this will force it closed. Unsaved world changes may be lost.`
    )
    if (confirmed) await invoke("control_job", {key: game.key, control: "stopGame"})
  } catch (error) {
    useUi.getState().notify(String(error))
  } finally {
    useUi.setState({ stopping: "" })
  }
}

type Props = { instance: Instance; variant?: "primary" | "play" | "card-play" }
export function PlayButton({instance, variant = "primary"}: Props) {
  const game = useDashboard().data?.game
  const launching = useUi(s => s.launching)
  const stopping = useUi(s => s.stopping)
  const client = useQueryClient()
  const play = usePlay()
  const compact = variant === "card-play"
  const active = game?.instance || launching
  if (active && active === instance.id) {
    const label = game?.stopping || (stopping && stopping === game?.key) ? "Stopping…" : "Stop"
    return <button type="button" className={variant + " game-stop"} disabled={!game || !!stopping || game.stopping}
      aria-label={label + " " + instance.name} title={"Stop " + instance.name}
      onClick={async () => {
        if (!game) return
        await stopGame(instance, game)
        await client.invalidateQueries({ queryKey: ["morn", "dashboard"] })
      }}>
      <Square size={compact ? 11 : 14} fill="currentColor" aria-hidden="true"/>{label}
    </button>
  }
  return <button type="button" className={variant} aria-label={"Play " + instance.name}
    disabled={!!active} title={active ? "Stop the current game before launching another instance" : "Play " + instance.name}
    onClick={() => play(instance)}>
    <Play size={compact ? 15 : 16} fill={variant === "primary" ? "none" : "currentColor"} aria-hidden="true"/>
    {!compact && "Play"}
  </button>
}
