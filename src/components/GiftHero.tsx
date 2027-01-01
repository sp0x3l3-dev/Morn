import type { CreatorBalance } from "../lib/engine"

function Burst({ x, y, color }: { x: number; y: number; color: string }) {
  return <g transform={`translate(${x} ${y})`} fill={color}>
    <g className="gift-burst">
      {Array.from({ length: 12 }, (_, n) => <g key={n} transform={`rotate(${n * 30})`}>
        <rect x="-1.5" y={n % 2 ? 14 : 19} width="3" height={n % 2 ? 6 : 10}/>
        <rect x="-1" y={n % 2 ? 24 : 34} width="2" height="2"/>
      </g>)}
    </g>
  </g>
}

function Present() {
  return <svg className="gift-art" viewBox="0 0 340 174" aria-hidden="true">
    <Burst x={58} y={70} color="#ff79b7"/>
    <Burst x={281} y={48} color="#6de5ff"/>
    <Burst x={236} y={114} color="#ffd161"/>
    <g fill="#fff3b4">
      <path d="M108 22h3v5h5v3h-5v5h-3v-5h-5v-3h5zM295 110h3v5h5v3h-5v5h-3v-5h-5v-3h5zM72 125h3v4h4v3h-4v4h-3v-4h-4v-3h4z"/>
      <path d="M125 76h4v4h-4zM50 112h3v3h-3zM213 25h4v4h-4zM86 26h3v3h-3zM272 95h4v4h-4z"/>
    </g>
    <ellipse fill="#0f071b" opacity=".46" cx="170" cy="155" rx="71" ry="8"/>
    <g className="gift-box">
      <path fill="#b62762" d="M122 109h96v40h-5v5h-86v-5h-5z"/>
      <path fill="#fa4586" d="M122 114h89v30h-5v4h-79v-4h-5z"/>
      <path fill="#ff8bb2" d="M126 117h5v24h-5z"/>
      <path fill="#f19432" d="M159 110h22v44h-22z"/>
      <path fill="#ffda6c" d="M159 114h17v34h-17z"/>
      <g className="gift-lid">
        <path fill="#ffae42" d="M167 95l-19-20h-15v6h-6v12h6v5h35l2-3 3 3h34v-5h6V81h-6v-6h-15l-19 20zm-20-11 9 9h-19v-9zm46 0h10v9h-19z" fillRule="evenodd"/>
        <path fill="#ffdf76" d="M164 85h12v13h-12z"/>
        <path fill="#d22666" d="M115 94h110v20H115z"/>
        <path fill="#ff6b9f" d="M115 94h104v14H115z"/>
        <path fill="#ffb6ce" d="M115 94h104v4H115z"/>
        <path fill="#ffad38" d="M157 94h26v20h-26z"/>
        <path fill="#fff1a0" d="M157 94h21v14h-21z"/>
      </g>
    </g>
    <g className="gift-coin">
      <path fill="#cb6823" d="M156 15h28v5h9v9h5v30h-5v9h-9v5h-28v-5h-9v-9h-5V29h5v-9h9z"/>
      <path fill="#ffca50" d="M156 10h28v5h9v9h5v29h-5v9h-9v5h-28v-5h-9v-9h-5V24h5v-9h9z"/>
      <path fill="#fff4ac" d="M156 10h28v5h-28v5h-5v5h-4v13h-5V24h5v-9h9z"/>
      <circle cx="170" cy="38" r="22" fill="#ed9228"/>
      <path d="M156 46V31l7 7 7-9 7 9 7-6v15" stroke="#fff5bc" strokeWidth="4" strokeLinejoin="round" fill="none"/>
      <circle cx="180" cy="27" r="3" fill="#fff5bc"/>
    </g>
  </svg>
}

export function GiftHero({ name, gift }: { name: string; gift: NonNullable<CreatorBalance["gift"]> }) {
  const coins = gift.newYear || gift.coins
  const extra = gift.coins - coins
  return <div className="gift-hero">
    <Present/>
    <h2 id="daily-title">{gift.newYear ? "Happy New Year!" : "A gift from Morn"}</h2>
    <strong>+{coins} {coins === 1 ? "coin" : "coins"}</strong>
    <p>{gift.newYear ? `Welcome to 2027, ${name}!` : `Added to ${name}’s balance`}</p>
    {extra > 0 && <p>+{extra} more {extra === 1 ? "coin" : "coins"} from Morn</p>}
  </div>
}
