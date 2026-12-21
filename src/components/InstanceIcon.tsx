import { Box } from "lucide-react"
import type { Instance } from "../lib/home"
import { useArtwork } from "../lib/engine"

export function InstanceIcon({ item }: { item: Instance }) {
  const snapshot = /^\d{2}w\d{2}[a-z]$|[-_]snapshot[-_]/i.test(item.version)
  const picture = useArtwork(snapshot ? "dirt" : "grass", !item.icon)
  return (
    <span className="block-icon" aria-hidden="true">
      {item.icon ? <img alt="" src={item.icon} draggable={false} /> :
        picture ? <img alt="" className="minecraft-block" src={picture} draggable={false} /> :
        <Box size={24} strokeWidth={1.6} />}
    </span>
  )
}
