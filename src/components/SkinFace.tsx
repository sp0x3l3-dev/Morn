import { useState } from "react"
import { UserRound } from "lucide-react"

// The face and hat start at (8,8) and (40,8) on both 64×32 and 64×64 skins.
export function SkinFace({ image }: { image: string | undefined }) {
  const [failed, setFailed] = useState<string>()
  if (!image || failed === image) return <UserRound size={19} aria-hidden="true"/>
  return (
    <span className="skin-face" aria-hidden="true">
      <img alt="" src={image} loading="lazy" onError={() => setFailed(image)}/>
      <img alt="" src={image} loading="lazy"/>
    </span>
  )
}
