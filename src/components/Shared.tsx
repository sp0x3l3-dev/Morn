import { useEffect, useRef, type ReactNode } from "react"
import { X, Check, Copy } from "lucide-react"
import { useState } from "react"
import { useUi } from "../lib/store"
import { useDashboard } from "../lib/engine"

export function Dialog({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const notice = useUi((s) => s.notice)
  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return (
    <dialog
      className="surface popup"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="inside">
        <button className="dismiss tool" aria-label="Close dialog" onClick={close}>
          <X size={17} />
        </button>
        <h2>{title}</h2>
        {children}
        {notice && <p className="warning" role="alert">{notice}</p>}
      </div>
    </dialog>
  )
}
export function Status({
  query,
}: {
  query: { isLoading: boolean; error: unknown; refetch: () => unknown }
}) {
  if (query.error)
    return (
      <div role="alert" className="warning">
        {String(query.error)}{" "}
        <button className="soft" onClick={() => void query.refetch()}>
          Retry
        </button>
      </div>
    )
  if (query.isLoading) return <div className="skeleton" aria-label="Loading" />
  return null
}
export function Target({ discovery = false }: { discovery?: boolean }) {
  const target = useUi((s) => s.discoverTarget)
  const selected = useUi((s) => s.selected)
  const select = useUi((s) => s.select)
  const list = useDashboard().data?.instances ?? []
  if (discovery && !list.length)
    return <button className="soft" onClick={() => useUi.getState().open("create")}>Create instance</button>
  return (
    <select
      aria-label="Target instance"
      value={discovery ? list.find((item) => item.id === target)?.id ?? "" : selected.id}
      onChange={(e) => {
        const i = list.find((item) => item.id === e.target.value)
        if (discovery) useUi.setState({ discoverTarget: i?.id ?? "", ...(i && { selected: i }), notice: "" })
        else if (i) select(i)
      }}
    >
      {discovery && <option value="">Browse only</option>}
      {list.map((i) => (
        <option key={i.id} value={i.id}>
          {i.name} · {i.loader} {i.version}
        </option>
      ))}
    </select>
  )
}
export function CopyText({ value }: { value: string }) {
  const [copied, set] = useState(false)
  const notify = useUi((s) => s.notify)
  return (
    <button
      className="soft"
      onClick={() =>
        void navigator.clipboard
          .writeText(value)
          .then(() => {
            set(true)
            setTimeout(() => set(false), 1800)
          })
          .catch(() => notify("Select the code to copy it manually."))
      }
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copied" : "Copy"}
    </button>
  )
}
export function stamp(time: number) {
  return new Date(time * 1000).toLocaleString(document.documentElement.lang || undefined)
}
export function goInstance(id: string) {
  const ui = useUi.getState()
  useUi.setState({ selected: Object.assign({}, ui.selected, { id }) })
  ui.go("Detail")
}
