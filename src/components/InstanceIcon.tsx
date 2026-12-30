import type { Instance } from "../lib/home"
import { artworkForVersion } from "../lib/versionArtwork"

export function InstanceIcon({ item }: { item: Instance }) {
  return (
    <span className="block-icon" aria-hidden="true">
      {item.icon ? <img alt="" src={item.icon} draggable={false} /> :
        <img alt="" className="version-art-icon" src={artworkForVersion(item.version)} draggable={false} />}
    </span>
  )
}
