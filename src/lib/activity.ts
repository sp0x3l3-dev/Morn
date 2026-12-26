export type Session = {
  id: number
  instance: string
  name: string
  version: string
  loader: string
  start: number
  seconds: number
  outcome: "closed" | "crash" | "stopped"
}
export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return seconds > 0 ? Math.floor(seconds) + "s" : "0m"
  return [minutes >= 60 ? Math.floor(minutes / 60) + "h" : "", minutes % 60 ? minutes % 60 + "m" : ""]
    .filter(Boolean).join(" ")
}

export function dayStart(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime() / 1000
}

// Local calendar boundaries can be 23 or 25 hours apart. Count only the
// seconds inside a day, even when the game was left running overnight.
export function overlap(s: Session, from: number, until: number) {
  return Math.max(0, Math.min(until, s.start + s.seconds) - Math.max(s.start, from))
}

export function within(s: Session, from: number, until: number) {
  return (s.start >= from && s.start < until) || overlap(s, from, until) > 0
}

export function breakdown(sessions: Session[], days: number, today: Date) {
  const from = dayStart(today, 1 - days)
  const until = dayStart(today, 1)
  const rows = sessions.filter(s => within(s, from, until))
  const timeline = Array.from({ length: days }, (_, i) => {
    const date = dayStart(today, 1 - days + i)
    const next = dayStart(today, 2 - days + i)
    const seconds = rows.reduce((n, s) => n + overlap(s, date, next), 0)
    return { date, next, seconds }
  })
  const totals = new Map<string, { id: string; name: string; seconds: number }>()
  for (const session of rows) {
    const { instance: id, name } = session
    const line = totals.get(id) ?? { id, name, seconds: 0 }
    line.seconds += overlap(session, from, until)
    totals.set(id, line)
  }
  return {
    rows, timeline, total: timeline.reduce((n, d) => n + d.seconds, 0),
    ranking: [...totals.values()].sort((a, b) => b.seconds - a.seconds),
    active: timeline.filter(d => d.seconds > 0).length,
  }
}
