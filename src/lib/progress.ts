export type Metrics = {
  key: string
  label: string
  done: number
  total: number
  paused: boolean
  preparation: { instance: string; step: string; completed: number; total: number } | null
  transfer: { received: number; expected: number | null; speed: number } | null
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"]
  let index = 0
  while (bytes >= 1024 && index < units.length - 1) {
    index++
    bytes /= 1024
  }
  return bytes.toFixed(index ? 1 : 0) + " " + units[index]
}

export function progressView(m: Metrics) {
  const p = m.preparation
  const transfer = m.transfer
  const title = p ? (p.completed === p.total ? "Ready · " : "Preparing · ") + p.instance : m.label
  const detail = p && p.completed < p.total
    ? ["Step", p.completed + 1, "of", p.total, "·", p.step].join(" ")
    : ""
  const parts: string[] = []
  if (p && m.label !== p.step) parts.push(m.label)
  if (transfer) {
    let bytes = formatBytes(transfer.received)
    if (transfer.expected) bytes += " / " + formatBytes(transfer.expected)
    parts.push(bytes)
    if (!m.paused) parts.push(formatBytes(transfer.speed) + "/s")
  }
  if (m.total) parts.push([m.done, "/", m.total, m.total === 1 ? "file" : "files"].join(" "))
  return {
    title: (m.paused ? "Paused · " : "") + title,
    detail,
    task: parts.join(" · "),
    value: transfer ? (transfer.expected ? transfer.received : undefined) : m.total ? m.done : undefined,
    max: transfer ? transfer.expected || 1 : m.total || 1,
  }
}
