import { useEffect, useLayoutEffect, Suspense, lazy, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "framer-motion"
import { InstanceRecovery } from "./components/CloudBackups"
import { Accounts } from "./components/Accounts"
import { useAccountEvents } from "./lib/auth"
import { Activity } from "./components/Activity"
import { Home } from "./components/Home"
import { Sidebar } from "./components/Sidebar"
import { UpdateIndicator } from "./components/LauncherUpdate"
import { TitleBar } from "./components/TitleBar"
import { CrashAlert, Settings, Servers, Downloads, Progress, Palette } from "./components/Tools"
import { Discover } from "./components/Discover"
import { Status } from "./components/Shared"
import { applyDisplay } from "./lib/desktop"
import { useUi } from "./lib/store"
import { useDashboard, useEvents } from "./lib/engine"

const GuestWilds = lazy(async () => ({ default: (await import("./components/GuestWilds")).GuestWilds }))
const Skins = lazy(async () => ({ default: (await import("./components/Skins")).Skins }))
const Instances = lazy(async () => ({ default: (await import("./components/Instances")).Instances }))
const Detail = lazy(async () => ({ default: (await import("./components/Instances")).Detail }))
const Editor = lazy(async () => ({ default: (await import("./components/Instances")).Editor }))
const Importer = lazy(async () => ({ default: (await import("./components/Instances")).Importer }))
const Friends = lazy(async () => ({ default: (await import("./components/Friends")).Friends }))
const Music = lazy(async () => ({ default: (await import("./components/Music")).Music }))

export default function App() {
  useAccountEvents()
  useEvents()
  const { modal, appearance, notice, page, detail, go, open, travel } = useUi()
  const [visits, remember] = useState({ Music: false, Friends: false })
  useEffect(() => {
    if (page === "Music" || page === "Friends") remember(old => ({ ...old, [page]: true }))
  }, [page])
  const dashboard = useDashboard()
  const data = dashboard.data
  const active = data?.instances.find((i) => i.id === detail)
  useLayoutEffect(() => {
    applyDisplay(appearance)
  }, [appearance])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (modal || document.querySelector("dialog[open]")) return
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault()
        travel(e.key === "ArrowLeft" ? -1 : 1, data?.instances ?? [])
        return
      }
      if (!e.ctrlKey && !e.metaKey) return
      switch (e.key.toLowerCase()) {
        case "k":
          open("palette")
          break
        case "n":
          open("create")
          break
        case "j":
          go("Downloads")
          break
        case ",":
          go("Settings")
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener("keydown", keys)
    return () => window.removeEventListener("keydown", keys)
  }, [modal, go, open, travel, data?.instances])

  return (
    <MotionConfig reducedMotion={data?.settings.reduced ? "always" : "user"}>
      <div className="launcher">
        <TitleBar>{data?.updater && <UpdateIndicator />}</TitleBar>
        <Sidebar />
        <CrashAlert />
        <Suspense fallback={null}>{(visits.Music || page === "Music") && <Music />}</Suspense>
        <Suspense fallback={null}>{(visits.Friends || page === "Friends") && <Friends />}</Suspense>
        <main hidden={page === "Music" || page === "Friends"} key={page + detail} data-page={page}>
          <div className="surface page">
            {page === "Guest Mode" ? <Suspense fallback={<div aria-label="Loading guest world" className="skeleton" />}><GuestWilds /></Suspense> : <>
            <Status query={dashboard} />
            {data && <InstanceRecovery data={data} />}
            {data && (
              <Suspense fallback={<div aria-label="Loading" className="skeleton" />}>
                {page === "Home" && <Home />}
                {page === "Activity" && <Activity />}
                {page === "Instances" && <Instances />}
                {page === "Detail" && (active ? <Detail key={active.id} i={active} /> : <Instances />)}
                {page === "Discover" && <Discover />}
                {page === "Skins" && <Skins />}
                {page === "Settings" && <Settings data={data} />}
                {page === "Servers" && <Servers s={data.settings} />}
                {page === "Downloads" && <Downloads data={data} />}
              </Suspense>
            )}
            </>}
          </div>
        </main>
        {page !== "Downloads" && <Progress mini />}
        {modal === "account" && <Accounts />}
        {modal === "palette" && <Palette />}
        <Suspense fallback={null}>
          {modal === "create" && <Editor />}
          {modal === "import" && <Importer />}
        </Suspense>
        {!modal && (
          <div role="status" className="notice-area">
            <AnimatePresence initial={false}>
              {notice && (
                <motion.div
                  key={notice}
                  className="notice"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                >
                  {notice}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </MotionConfig>
  )
}
