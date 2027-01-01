import type { CSSProperties } from "react"
import { cardText, type CardDesign, type EventGift } from "../lib/giftCards"

// Small original pixel illustrations. Each column is a six-unit square.
const art: Record<CardDesign["art"], string[]> = {
  present: [
    "  BBB   BBB  "," BWWWB BWWWB "," BWWBBHBBWWB ","  BBBHHHBBB  ","HAAAAAAAAAAAH",
    "HAAAAHHHAAAAA","DDDDDHHHDDDDD"," ABBBHHHBBBA "," AWAAHHHAAAA "," AWAAHHHAAAA ",
    " AAAAHHHAAAA "," DDDDHHHDDDD ",
  ],
  coin: [
    "    AAAAA    ","  AAHHHHHAA  "," AHHAAAAAAAB "," AHAAAAAAAAB ","AHAAHAAAHAABB",
    "AHAAHHHHHAABB","AHAAHAHAHAABB","AHAHAAHAAHABB"," AAAAAAAAAAB "," BAAAAAAAAAB ",
    "  BBBAAABBB  ","    BBBBB    ",
  ],
  heart: [
    "  AAA   AAA  "," AHHAA AAAAA ","AHHHAAAAAAAAA","AHHAAAAAAAAAA","AAAAAAAAAAAAB",
    " AAAAAAAAAAB ","  AAAAAAAAB  ","   AAAAAAB   ","    AAAAB    ","     AAB     ","      B      ",
  ],
  star: [
    "      H      ","     HHA     ","     HAA     ","    HHAAA    ","HHHHHAAAAAAAB",
    " HAAAAAAAAAB ","  AAAAAAAAB  ","   AAAAAAB   ","   AAAHAAB   ","  AAAA AAAA  ","  AAB   AAB  ","  B       B  ",
  ],
  crown: [
    "      H      ","     HAH     ","H     A     H","AA   HAA   AA","AHH  HAA  HAA",
    " HHHHHAAAHAA "," HAAAAAAAAAA ","  AAACCCAAA  ","  BBBAAABBB  ","  HAAAAAAAA  ","  BBBBBBBBB  ",
  ],
  rocket: [
    "      A      ","     HAA     ","    HHAAA    ","    HHHHW    ","   HHCCCWW   ",
    "   HHCCHWW   ","   HHCCCWW   ","  AHHHHHWWA  "," AAHHHHHWWAA "," ABBBAAABBBA ",
    "    AHHHA    ","     GGG     ","      G      ",
  ],
  gem: [
    "   HHHHHHH   ","  HAAHHHAAA  "," HAAHHHHHAAA ","HAAHAAAAAHAAA","HHHHHHHHHHHHH",
    " BAHAAAAAHAE ","  BAHAAAHAE  ","   BAHAAHE   ","    BAHHE    ","     BHE     ","      E      ",
  ],
  cake: [
    "   G  G  G   ","   H  H  H   ","   A  A  A   ","   A  A  A   "," HHHHHHHHHHH ",
    "HHHHHHHHHHHHH","HHAHHHAHHHAHH","BHAAHAAAHAAAB","BAAAAAAAAAAAB","BHHHHHHHHHHHB","BAAAAAAAAAAAB"," DDDDDDDDDDD ",
  ],
}
const colors: Record<string, string> = {
  A: "var(--card-accent)", H: "#fff3ce", W: "#fff", B: "var(--card-shade)",
  C: "#49e4ff", G: "#ff9d43", D: "#dc4386", E: "#7c68ec",
}
export function PixelIcon({ icon }: { icon: CardDesign["art"] }) {
  const rows = art[icon]
  return <svg viewBox="0 0 90 90" aria-hidden="true" className="card-art" shapeRendering="crispEdges">
    <g transform={`translate(6 ${45 - rows.length * 3})`}>
      {rows.map((row, y) => Array.from(row, (key, x) => key !== " " &&
        <rect key={y * 20 + x} x={6 * x} y={6 * y} width="6" height="6" fill={colors[key]}/>))}
    </g>
  </svg>
}

function Confetti({ effect }: { effect: CardDesign["effect"] }) {
  if (effect === "none") return null
  if (effect === "fireworks") return <svg className="event-sky" viewBox="0 0 320 120" aria-hidden="true">
    {[[54,44],[258,66],[215,22],[94,88]].map(([x,y], i) =>
      <g key={i} transform={`translate(${x} ${y}) scale(${i > 1 ? .53 : 1})`} fill={["var(--card-accent)","#78eefc","#fea2d7","#fdf6c0"][i]}>
        <g className="event-burst" style={{animationDelay: i * .17 + "s"}}>
          {Array.from({length:14},(_,n)=><g key={n} transform={`rotate(${360*n/14})`}>
            <rect x="-1.6" y="12" width="3.2" height={n%2 ? 11 : 6} rx="1"/>
            <circle cy={n%2 ? 32 : 26} r="1.7"/>
          </g>)}
        </g>
      </g>)}
  </svg>
  return <div className="event-sky" aria-hidden="true">
    {Array.from({length:26},(_,i)=><i key={i} className={"fleck " + effect}
      style={{left: (i * 31 % 96 + 1) + "%", top:(i * 47 % 88 + 4) + "%",
        animationDelay: (i % 6) * .075 + "s", rotate:effect === "confetti" ? (i*47)+"deg" : "none"}}/>)}
  </div>
}

export function GiftCard({ gift, name, preview = false }: { gift: EventGift; name: string; preview?: boolean }) {
  const d = gift.design
  const style = { "--card-bg": d.background, "--card-accent": d.accent,
    "--card-time": { slow:"1.9s", normal:"1.25s", fast:".8s" }[d.speed] } as CSSProperties
  return <div className="event-card" style={style} data-motion={d.motion} data-border={d.border} data-font={d.font}>
    {d.sender && <div className="event-by">{d.sender}</div>}
    <div className="event-stage"><Confetti effect={d.effect}/><PixelIcon icon={d.art}/></div>
    <h2 id={preview ? undefined : "daily-title"}>{cardText(d.title, name)}</h2>
    <strong>+{gift.coins.toLocaleString()} {gift.coins === 1 ? "coin" : "coins"}</strong>
    {d.message && <p>{cardText(d.message, name)}</p>}
  </div>
}
