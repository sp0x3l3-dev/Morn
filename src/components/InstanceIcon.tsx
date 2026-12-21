import type { Instance } from "../lib/home"

const palettes = [
  ["#9dd987", "#76ba65", "#468f54", "#976143", "#714634", "#58392f"],
  ["#ffafc5", "#f67ca3", "#bb547f", "#834768", "#60365d", "#492950"],
  ["#8baafe", "#7299f7", "#4779cc", "#505c90", "#39416f", "#2d3356"],
  ["#ffc582", "#f29a5c", "#ba6949", "#7e5243", "#643e36", "#4d332e"],
  ["#c6a5ff", "#ad80ef", "#8257c7", "#674a88", "#48336c", "#3c2d54"],
  ["#89e7d4", "#55c5b9", "#378f94", "#526e7b", "#375366", "#2b4059"],
] as const

function Block({ variant }: { variant: number }) {
  const [top, light, edge, side, dark, shade] = palettes[variant] ?? palettes[0]
  return (
    <svg viewBox="0 0 48 52" fill="none" aria-hidden="true" strokeLinejoin="round">
      <path d="m2 13 22-11 22 11v26L24 50 2 39Z" fill={dark} />
      <g transform="matrix(1 .5 0 1 2 13)">
        <path fill={side} d="M0 0h22v26H0z"/>
        <path fill={dark} d="M0 13h5v4H0zm9 4h4v5H9zm9-5h4v5h-4zM4 22h4v4H4z"/>
        <path fill="#fff" opacity=".14" d="M5 12h4v4H5zm9 9h4v4h-4z"/>
        <path fill={light} d="M0 0h22v9h-5v4h-5V8H8v2H3V7H0Z"/>
        <path fill={edge} d="M4 3h4v4H4zm8 4h5v4h-5zm6-5h4v4h-4z"/>
      </g>
      <g transform="matrix(1 -.5 0 1 24 24)">
        <path fill={shade} d="M0 20h4v5H0zm8-5h6v5H8zm10 6h4v5h-4z"/>
        <path fill={side} d="M3 11h5v4H3zm10 10h4v4h-4z"/>
        <path fill={edge} d="M0 0h22v8h-4v4h-5V9H9V6H5v4H0Z"/>
        <path fill={light} d="M4 0h5v4H4zm10 4h4v4h-4z"/>
      </g>
      <path d="M2 13 24 2l22 11-22 11Z" fill={top}/>
      <path fill={light} d="m9 14 6-3 5 2.5-6 3zm12-7 5-2.5 6 3-5 2.5zm6 9 8-4 5 2.5-8 4z" opacity=".82"/>
      <path fill="white" opacity=".38" d="m19 18 5-2.5 5 2.5-5 2.5zm-5-9 5-2.5 3 1.5-5 2.5z"/>
      <path d="m2 13 22 11 22-11" stroke="#fff" opacity=".22"/>
    </svg>
  )
}
export function InstanceIcon({ item }: { item: Instance }) {
  const variant = Array.from(item.name).reduce((n, char) => (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0, 0) % palettes.length
  return <span className="block-icon" aria-hidden="true">
    {item.icon ? <img alt="" src={item.icon} /> : <Block variant={variant} />}
  </span>
}
