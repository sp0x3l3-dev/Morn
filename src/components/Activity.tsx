import { useEffect, useId, useState } from "react"
import { ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronRight, Clock3, Gamepad2, History, Play, Settings2, Timer, Trash2 } from "lucide-react"
import { breakdown, dayStart, duration, within, type Session } from "../lib/activity"
import { run, useDashboard, usePlay, useRead } from "../lib/engine"
import { useUi } from "../lib/store"
import { Dialog, Status } from "./Shared"
import { InstanceIcon } from "./InstanceIcon"

const dateLabel = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: "short" })
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
const outcome = { closed: "Completed", stopped: "Stopped", crash: "Crashed" }

function useToday() {
  const [value, update] = useState(() => dayStart(new Date()))
  useEffect(() => {
    const tick = () => update(dayStart(new Date()))
    const interval = setInterval(tick, 60_000)
    window.addEventListener("focus", tick)
    return () => { clearInterval(interval); window.removeEventListener("focus", tick) }
  }, [])
  return new Date(value * 1000)
}

type Stats = ReturnType<typeof breakdown>
function Chart({ stats, selected, choose }: { stats: Stats; selected?: number; choose?: (index: number) => void }) {
  const id = useId().replace(/[^a-z\d]/gi, "")
  const [hover, focus] = useState(-1)
  const days = stats.timeline
  const high = Math.max(60, ...days.map(d => d.seconds))
  const points = days.map((day, index) => ({
    x: (index + 0.5) * 600 / days.length, y: 92 - day.seconds / high * 79,
    label: dateLabel.format(day.date * 1000), ...day,
  }))
  const active = points[hover] ?? points[selected ?? -1]
  let path = ""
  points.forEach(({ x, y }, index) => {
    const previous = points[index - 1]
    if (!previous) path = "M 0 " + y + " H " + x
    else {
      const mid = (previous.x + x) / 2
      path += [" C", mid, previous.y, mid, y, x, y].join(" ")
    }
  })
  path += " H 600"
  return <div className="time-chart" onMouseLeave={() => focus(-1)} onBlur={() => focus(-1)}>
    <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="var(--accent)" stopOpacity=".44" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity=".02"/>
        </linearGradient>
      </defs>
      {[13, 53, 92].map(y => <path key={y} d={"M0 " + y + "h600"} stroke="var(--line)" strokeDasharray="4 4" />)}
      <path d={path + " V 100 H 0 Z"} fill={"url(#" + id + ")"} className="chart-fill"/>
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.7" vectorEffect="non-scaling-stroke" pathLength="1" className="chart-stroke"/>
    </svg>
    {points.map((point, index) => {
      const text = point.label + " · " + duration(point.seconds)
      const visible = days.length === 7 || index % Math.ceil(days.length / 6) === 1
      return <button key={point.date} type="button" aria-label={text} className="chart-day"
        aria-pressed={choose ? selected === index : undefined}
        onMouseEnter={() => focus(index)} onFocus={() => focus(index)}
        onClick={() => { focus(index); choose?.(index) }} data-highlight={point === active}>
        {(days.length === 7 || active === point) && <i style={{ top: point.y + "%" }}/>}
        {visible && <span>{days.length === 7 ? shortDay.format(point.date * 1000) : point.label}</span>}
      </button>
    })}
    {active && <output style={{ left: "clamp(66px, " + active.x / 6 + "%, 100% - 66px)" }}>
      {active.label} · {duration(active.seconds)}
    </output>}
  </div>
}

function Row({ item, compact = false }: { item: Session; compact?: boolean }) {
  const live = useDashboard().data?.instances.find(i => i.id === item.instance)
  const go = useUi(s => s.go)
  const play = usePlay()
  return <div className="session-row">
    {live ? <InstanceIcon item={live} /> : <History size={21}/>}
    <div className="session-title">
      <b className="block truncate">{item.name}</b>
      <small className="truncate">{compact ? dateLabel.format(item.start * 1000) + " · " + time.format(item.start * 1000) :
        item.loader + " " + item.version}</small>
    </div>
    {!compact && <>
      <small title={new Date(item.start * 1000).toLocaleString()}>{new Date(item.start * 1000).toLocaleDateString()} · {time.format(item.start * 1000)}</small>
      <span className="result" data-result={item.outcome}>{outcome[item.outcome]}</span>
    </>}
    <b>{duration(item.seconds)}</b>
    {live && (compact ? <button className="card-play" aria-label={"Play " + live.name} onClick={() => play(live)}>
      <Play size={14} fill="currentColor" /></button> :
      <button className="tool" title={"Open " + live.name} onClick={() => go("Detail", live)}><ChevronRight/></button>)}
  </div>
}

export function ActivitySummary() {
  const go = useUi(s => s.go)
  const query = useRead("activity", "", {})
  const today = useToday()
  if (!query.data) return <Status query={query}/>
  const { sessions, enabled } = query.data
  if (!sessions.length) return <button className="box row summary-empty" onClick={() => go("Activity")}>
    <ChartNoAxesCombined /><span className="grow"><b>Playtime &amp; activity</b>
      <small>{enabled ? "Your stats will appear here after you close Minecraft." : "Session recording is paused."}</small></span>
    <ArrowRight /></button>
  const stats = breakdown(sessions, 7, today)
  return <section className="activity-grid compact-activity" aria-label="Weekly activity">
    <div className="box">
      <div className="section-line"><h3><ChartNoAxesCombined/>Playtime</h3>
        <button className="page-link" onClick={() => go("Activity")}>View activity <ArrowRight/></button></div>
      <div className="stat-value">{duration(stats.total)}<small>Last 7 days</small></div>
      <Chart stats={stats}/>
    </div>
    <div className="box">
      <div className="section-line"><h3><History/>Recent sessions</h3>
        <button className="page-link" onClick={() => go("Activity")}>History <ArrowRight/></button></div>
      {sessions.slice(0, 3).map(row => <Row key={row.id} item={row} compact/>)}
    </div>
  </section>
}

function Tracking({ enabled, close, busy }: { enabled: boolean; close: () => void; busy: boolean }) {
  const [confirm, ask] = useState(false)
  const [saving, wait] = useState(false)
  async function save(clear: boolean) {
    wait(true)
    const result = await run("setActivity", "", clear ? { clear: true } : { enabled: !enabled })
    wait(false)
    if (result !== undefined) close()
  }
  return <Dialog title="Playtime settings" close={close}>
    <p>History stays on this device and covers all accounts. Morn records the instance name, Minecraft version, loader, start time, duration and how the game closed.</p>
    <p>Time includes game startup and menus. It excludes downloads, backups and demo launches.</p>
    {busy && <p>Finish the current task before changing recording or clearing history.</p>}
    <button className="soft" disabled={busy || saving} onClick={() => void save(false)}>
      {enabled ? "Pause recording" : "Resume recording"}</button>
    {confirm && <p>Clear all playtime and session history on this device? This can’t be undone. Your instances and worlds will stay intact.</p>}
    <button className="soft danger" disabled={busy || saving} onClick={() => confirm ? void save(true) : ask(true)}>
      <Trash2/>{confirm ? "Yes, clear history" : "Clear history"}</button>
  </Dialog>
}

export function Activity() {
  const query = useRead("activity", "", {})
  const dashboard = useDashboard().data
  const [filter, select] = useState("")
  const [days, range] = useState(7)
  const [selected, pick] = useState(-1)
  const [settings, configure] = useState(false)
  const [limit, more] = useState(10)
  const [all, showAll] = useState(false)
  const today = useToday()
  if (!query.data) return <Status query={query}/>
  const { sessions, enabled } = query.data
  const options = new Map(dashboard?.instances.map(i => [i.id, i.name]))
  for (const s of sessions) if (!options.has(s.instance)) options.set(s.instance, s.name)
  const data = sessions.filter(s => !filter || s.instance === filter)
  const stats = breakdown(data, days, today)
  const day = stats.timeline[selected]
  const list = day ? stats.rows.filter(s => within(s, day.date, day.next)) : all ? data : stats.rows
  function reset() { pick(-1); more(10) }
  return <>
    <div className="row wrap activity-heading">
      <h1 className="grow">Activity</h1>
      <select aria-label="Filter by instance" value={filter} onChange={e => { select(e.target.value); reset() }}>
        <option value="">All instances</option>
        {[...options].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <div className="period">{[7, 30].map(n => <button key={n} aria-pressed={days === n}
        onClick={() => { range(n); reset(); showAll(false) }}>{n} days</button>)}</div>
      <button className="soft" title="Playtime settings" aria-label="Playtime settings" onClick={() => configure(true)}><Settings2/></button>
    </div>
    {!enabled && <p>Recording paused. Resume it in Playtime settings.</p>}
    <div className="metrics">
      {([
        [Clock3, "All-time playtime", duration(data.reduce((n, s) => n + s.seconds, 0))],
        [Gamepad2, "Sessions", stats.rows.length],
        [CalendarDays, "Active days", stats.active + " / " + days],
        [Timer, "Average session", duration(Math.round(stats.total / Math.max(1, stats.rows.length)))],
      ] as const).map(([Icon, title, value]) => <div key={title} className="box">
        <small><Icon/>{title}</small><div className="stat-value">{value}</div>
      </div>)}
    </div>
    <div className="activity-grid">
      <div className="box">
        <div className="section-line"><h3><ChartNoAxesCombined/>Daily playtime</h3><small>Last {days} days</small></div>
        <div className="stat-value">{duration(stats.total)}</div>
        <Chart key={days + filter} stats={stats} selected={selected}
          choose={index => { pick(selected === index ? -1 : index); more(10); showAll(false) }}/>
      </div>
      <div className="box">
        <div className="section-line"><h3><Gamepad2/>Most played</h3><small>Last {days} days</small></div>
        <div className="ranking">
          {stats.ranking.slice(0, 4).map((line, index) => <button key={line.id}
            title={filter ? "Show all instances" : "Filter by " + line.name}
            onClick={() => { select(filter ? "" : line.id); reset() }}>
            <span className="section-line"><b className="truncate">{line.name}</b>{duration(line.seconds)}</span>
            <span className="rank-bar"><i style={{ width: 100 * line.seconds / Math.max(1,stats.total) + "%", background: ["var(--accent)", "#a38cff", "#56c4d1", "#f5b059"][index] }}/></span>
          </button>)}
          {!stats.ranking.length && <p>No sessions in this period.</p>}
        </div>
      </div>
    </div>
    <section className="box session-log">
      <div className="section-line">
        <h3><History/>Session history <small>{list.length}</small></h3>
        <button className="page-link" onClick={() => { reset(); showAll(!all) }}>
          {day ? dateLabel.format(day.date * 1000) + " · Show all" : all ? "Show last " + days + " days" : "Show all dates"}<ArrowRight/>
        </button>
      </div>
      {list.slice(0, limit).map(row => <Row key={row.id} item={row}/>)}
      {!list.length && <p>{!sessions.length ? "After you close Minecraft, new sessions will appear here on this device." : "No sessions match this selection."}</p>}
      {list.length > limit && <button className="soft" onClick={() => more(limit + 10)}>Show more sessions</button>}
    </section>
    {settings && <Tracking enabled={enabled} busy={!!dashboard?.job} close={() => configure(false)}/>}
  </>
}
