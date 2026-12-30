import { useState } from "react"
import type { Instance } from "../lib/home"
import { artworkForVersion, officialArtwork, releaseArtworkKind } from "../lib/versionArtwork"
import { useArtwork } from "../lib/engine"

export function InstanceIcon({ item }: { item: Instance }) {
  const kind=releaseArtworkKind(item.version)
  const known=officialArtwork(item.version)
  const remote=useArtwork(kind ?? "release-0.0",!item.icon && !!kind && !known)
  const official=known?.image ?? remote
  const [failed,markFailed]=useState<string>()
  const source=official && failed!==official ? official : undefined
  return (
    <span className="block-icon" aria-hidden="true">
      {item.icon ? <img alt="" src={item.icon} draggable={false} /> :
        <img alt="" className="version-art-icon" src={source ?? artworkForVersion(item.version)} draggable={false}
          title={source ? "Official Minecraft release article · Mojang" : undefined} referrerPolicy="no-referrer"
          onError={()=>{if(source)markFailed(source)}} />}
    </span>
  )
}
