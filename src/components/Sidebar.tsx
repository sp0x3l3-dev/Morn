import { ChartNoAxesCombined, Users, Music2, Compass, Download, House, LibraryBig, Plus, Server, Settings, Shirt } from "lucide-react"
import { useUi, type Page } from "../lib/store"
import { useAccounts } from "../lib/auth"
import { SkinFace } from "./SkinFace"
import { useDashboard, useRead } from "../lib/engine"
import { Logo } from "./Logo"
import { InstanceIcon } from "./InstanceIcon"

const primary = [["Home", House], ["Discover", Compass], ["Instances", LibraryBig], ["Activity", ChartNoAxesCombined]] as const
const tools = [["Friends", Users], ["Servers", Server], ["Music", Music2], ["Skins", Shirt], ["Downloads", Download], ["Settings", Settings]] as const

export function Sidebar() {
  const { page, detail, go, open } = useUi()
  const { data } = useDashboard()
  const profile = useAccounts().data?.accounts.find(p => p.active && p.signedIn && !p.removing)?.profile
  const worn = profile?.skins.find(s => s.active)
  const current = useRead("skinTexture", profile?.id ?? "",
    { kind: "skin", texture: worn?.id ?? "", revision: worn?.url ?? "" }, !!profile)
  function link([name, Icon]: readonly [Page, typeof House]) {
    return <button key={name} aria-label={name} data-hint={name}
      aria-current={page === name ? "page" : undefined} onClick={() => go(name)}>
      {name === "Skins" && current.data?.image ? <SkinFace image={current.data.image}/> : <Icon />}
      {name === "Downloads" && data?.job && <i className="activity-dot" />}
    </button>
  }
  return (
    <aside className="rail">
      <button className="rail-brand" aria-label="Morn home" title="Morn" onClick={() => go("Home")}><Logo /></button>
      <nav aria-label="Main navigation">
        {primary.map(link)}
        <button className="add-instance" aria-label="Create instance" title="Create instance (Ctrl+N)"
          onClick={() => open("create")}><Plus /></button>
      </nav>
      <nav className="rail-items" aria-label="Instance shortcuts">
        {data?.instances.map((item) => (
          <button key={item.id} title={item.name} aria-label={item.name}
            aria-current={detail === item.id ? "page" : undefined}
            onClick={() => go("Detail", item)}><InstanceIcon item={item} /></button>
        ))}
      </nav>
      <nav aria-label="Tools">{tools.map(link)}</nav>
    </aside>
  )
}
