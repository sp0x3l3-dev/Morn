import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import { useDashboard, usePlay } from "../lib/engine"
import { describe, greeting, type Instance } from "../lib/home"
import { useUi } from "../lib/store"

import { LookPicker } from "./LookPicker"

function useGreeting() {
  const [text, setText] = useState(() => greeting(new Date().getHours()))
  useEffect(() => {
    function update() {
      setText(greeting(new Date().getHours()))
    }
    const timer = window.setInterval(update, 15_000)
    window.addEventListener("focus", update)
    document.addEventListener("visibilitychange", update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", update)
      document.removeEventListener("visibilitychange", update)
    }
  }, [])
  return text
}

export function InstanceCard({ instance }: { instance: Instance }) {
  const select = useUi((state) => state.select)
  const selected = useUi((state) => state.selected)
  return (
    <button
      className="instance-card flex min-w-0 items-center text-left"
      aria-pressed={instance.id === selected.id}
      onClick={() => select(instance)}
    >
      <span className="instance-letter grid shrink-0 place-items-center" aria-hidden="true">
        {instance.icon ? <img src={instance.icon} alt="" /> : instance.name[0]}
      </span>
      <span className="instance-copy flex min-w-0 flex-col">
        <strong className="truncate">{instance.name}</strong>
        <span className="truncate">
          {instance.loader} {instance.version}
        </span>
      </span>
    </button>
  )
}

export function Home() {
  const title = useGreeting()
  const selected = useUi((state) => state.selected)
  const open = useUi((state) => state.open)
  const play = usePlay()
  const data = useDashboard().data?.instances ?? []
  const active = data.find((i) => i.id === selected.id) ?? data[0]
  return (
    <main className="home-page">
      <div className="home-content">
        <h1>{title}</h1>
        <p className="subtitle">Pick up where you left off.</p>
        <section className="hero flex items-end justify-between" aria-labelledby="hero-title">
          <motion.div
            className="hero-info min-w-0"
            key={active?.id}
            initial={{ opacity: 0.72 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.13 }}
            aria-live="polite"
          >
            <h2 id="hero-title">{active?.name ?? "Your first instance"}</h2>
            <p>{active ? describe(active) : "Choose a game version and loader to get started."}</p>
          </motion.div>
          <button className="play shrink-0" onClick={() => (active ? play(active) : open("create"))}>
            {active ? "Play" : "Create"}
          </button>
        </section>
        <section aria-labelledby="instances-title" className="instances">
          <h2 id="instances-title">Your instances</h2>
          <div className="instance-grid grid grid-cols-3">
            {data.map((instance) => (
              <InstanceCard instance={instance} key={instance.id} />
            ))}
          </div>
        </section>
      </div>
      <LookPicker />
    </main>
  )
}
