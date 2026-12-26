import { useEffect, useRef, useState, type ReactNode } from "react"
import { Hand, Footprints, Music2, Pause, Play, Rotate3D, PersonStanding, RotateCcw } from "lucide-react"
import { useReducedMotion } from "framer-motion"
import { useUi } from "../lib/store"
import { useDashboard } from "../lib/engine"
import type { ModelClothes, SkinStage as Scene } from "../lib/skinStage"
import type { Motion } from "../lib/skinMotion"

const poses = [["Idle", PersonStanding], ["Walk", Footprints], ["Wave", Hand], ["Dance", Music2]] as const

export function SkinStage({ clothes, title, preview, turn, children, emote, stopEmote }: {
  emote: number
  stopEmote: () => void
  clothes: ModelClothes | null
  title: string
  preview: boolean
  turn: { back: boolean }
  children: ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [scene, ready] = useState<Scene>()
  const [error, problem] = useState("")
  const [retry, restart] = useState(0)
  const system = useReducedMotion()
  const reduced = Boolean(useDashboard().data?.settings.reduced || system)
  const [motion, animate] = useState<Motion>("Idle")
  const [paused, pause] = useState(reduced)
  const [layers, raise] = useState(true)
  const [spin, rotate] = useState(false)
  useEffect(() => {
    if (emote >= 0) { animate(emote); pause(reduced) }
    else animate(last => typeof last === "number" ? "Idle" : last)
  }, [emote, reduced])
  useEffect(() => { pause(reduced); rotate(false) }, [reduced])
  useEffect(() => {
    let gone = false
    let stage: Scene | undefined
    void import("../lib/skinStage").then(({ createStage }) => {
      if (gone || !canvas.current) return
      stage = createStage(canvas.current, problem)
      ready(stage)
    }).catch(() => { if (!gone) problem("Could not start the 3D preview. Check WebGL support.") })
    return () => { gone = true; stage?.dispose() }
  }, [retry])
  useEffect(() => {
    if (scene) {
      problem("")
      scene.mount(clothes)
    }
  }, [scene, clothes])
  useEffect(() => { scene?.set({ motion, paused, spin, reduced, layers }) }, [scene, motion, paused, spin, reduced, layers])
  useEffect(() => { rotate(false); scene?.face(turn.back) }, [scene, turn])
  const unavailable = !clothes || !scene || Boolean(error)
  function face(back: boolean) { rotate(false); scene?.face(back) }
  return (
    <section className="skin-studio" aria-label="3D dressing room">
      <div className="skin-set">
        <canvas key={retry} ref={canvas} tabIndex={unavailable ? -1 : 0}
          aria-label={title + " in 3D. Drag or use the arrow keys to rotate. Home resets the view."}
          onPointerDown={() => rotate(false)} />
        {clothes && <div className="skin-caption">
          <span>{preview ? "Preview" : "Now wearing"}</span>
          <strong className={preview ? undefined : "player-badge"}>{title}</strong>
        </div>}
        {error ? <div className="skin-info" role="alert">{error}
          <button className="soft" onClick={() => { problem(""); ready(undefined); restart(n => n + 1) }}>Retry</button>
        </div> : children}
        {!unavailable && <div className="skin-angles">
          <button title="Show front" onClick={() => face(false)}>Front</button>
          <button title="Show back" onClick={() => face(true)}>Back</button>
          <button title="Auto rotate" aria-label="Auto rotate" aria-pressed={spin}
            onClick={() => { rotate(!spin); if (!spin) pause(false) }}><Rotate3D size={17} /></button>
        </div>}
      </div>
      <div className="skin-controls" role="group" aria-label="Animation">
        {poses.map(([name, Icon]) => <button key={name} aria-pressed={name === motion} disabled={unavailable}
          onClick={() => { stopEmote(); animate(name); if (!reduced) pause(false) }}><Icon size={16} />{name}</button>)}
        <div className="push" />
        <button disabled={unavailable} onClick={() => { stopEmote(); face(false); animate("Idle"); pause(reduced) }}
          title="Reset pose" aria-label="Reset pose"><RotateCcw size={16}/></button>
        <button disabled={unavailable} onClick={() => pause(!paused)}
          title={paused ? "Play animation" : "Pause animation"} aria-label={paused ? "Play animation" : "Pause animation"}>
          {paused ? <Play size={16} fill="currentColor"/> : <Pause size={16} fill="currentColor"/>}
        </button>
      </div>
      <div className="row wrap layer-option">
        <label className="check"><input type="checkbox" checked={layers}
          onChange={e => raise(e.target.checked)}/>3D skin layers</label>
        <div className="push"/>
        <button className="back" onClick={() => useUi.getState().go("Discover", undefined, "mod",
          {project_id:"3dskinlayers", title:"3D Skin Layers", project_type:"mod"})}>Find compatible mod</button>
      </div>
    </section>
  )
}
