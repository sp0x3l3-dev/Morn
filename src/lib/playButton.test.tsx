import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { PlayButton, stopGame } from "../components/PlayButton"
import { launchGame, type GameSession } from "./engine"
import { defaults } from "./home"
import { useUi } from "./store"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }))

const instance = { ...defaults(), id: "one", name: "Modded" }
const other = { ...instance, id: "two" }
const game = { instance: instance.id, key: "launch-key", stopping: false }

function render(active: GameSession | null, label: string, target = instance, variant: "primary" | "play" | "card-play" = "primary") {
  const client = new QueryClient()
  client.setQueryData(["morn", "dashboard", "", {}], {
    game: active, job: ["work-key", { label }], instances: [instance, other],
  })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}>
    <PlayButton instance={target} variant={variant}/>
  </QueryClientProvider>)
  client.clear()
  return html
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  useUi.getState().notify("")
  useUi.setState({ launching: "", stopping: "" })
})

it("shows Stop on the launching instance across views and changing work labels", () => {
  for (const label of ["Background backup", "Launch", "Downloading libraries", "Playing"]) {
    for (const variant of ["primary", "play", "card-play"] as const) {
      const html = render(game, label, instance, variant)
      expect(html).toContain('class="' + variant + ' game-stop"')
      expect(html).toContain("Stop</button>")
      expect(html).not.toContain("disabled")
    }
    const sameName = render(game, label, other)
    expect(sameName).toContain("Play</button>")
    expect(sameName).toContain("disabled")
  }
})

it("disables Stop while stopping and restores Play even during the post-game backup", () => {
  const stopping = render({ ...game, stopping: true }, "Playing")
  expect(stopping).toContain("Stopping…</button>")
  expect(stopping).toContain("disabled")
  for (const label of ["Prepare", "Background backup", "Playing"]) {
    const html = render(null, label)
    expect(html).toContain("Play</button>")
    expect(html).not.toContain("disabled")
  }
})

it("only stops the confirmed session and ignores duplicate clicks", async () => {
  const confirm = vi.fn(() => false)
  vi.stubGlobal("window", { confirm })
  await stopGame(other, game)
  await stopGame(instance, { ...game, stopping: true })
  expect(confirm).not.toHaveBeenCalled()
  await stopGame(instance, game)
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Unsaved world changes"))
  expect(invoke).not.toHaveBeenCalled()
  confirm.mockReturnValue(true)
  await Promise.all([stopGame(instance, game), stopGame(instance, game)])
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(invoke).toHaveBeenCalledWith("control_job", { key: game.key, control: "stopGame" })
  expect(useUi.getState().stopping).toBe("")
})

it("marks the launch immediately and recovers after exit or a failed offline launch", async () => {
  let finish!: () => void
  vi.mocked(invoke).mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
  const pending = launchGame("launch", instance.id, "world:Home")
  expect(useUi.getState().launching).toBe(instance.id)
  await launchGame("launch", other.id)
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(invoke).toHaveBeenCalledWith("operate", { request: {
    action: "launch", id: instance.id, args: { quick: "world:Home" },
  } })
  finish()
  await pending
  expect(useUi.getState().launching).toBe("")
  vi.mocked(invoke).mockRejectedValueOnce("No Java")
  await launchGame("offlineLaunch", other.id)
  expect(useUi.getState().launching).toBe("")
  expect(useUi.getState().notice).toBe("No Java")
})
