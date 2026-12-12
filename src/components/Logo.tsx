import { useId } from "react"
import type { Look } from "../lib/desktop"

function Hot() {
  return (
    <>
      <path
        d="M3.2 25.5V11.8L9.6 19L16 9.6L22.4 19L28.8 11.8V25.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="25" cy="6.8" r="3.2" fill="currentColor" />
      <circle cx="25" cy="6.8" r="3.2" fill="white" opacity=".35" />
    </>
  )
}

function Rose() {
  const gradient = useId().replaceAll(":", "")
  return (
    <>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".52" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M4.6 21A11.4 11.4 0 0 1 27.4 21Z" fill="currentColor" />
      <path d="M4.6 21A11.4 11.4 0 0 1 27.4 21Z" fill={`url(#${gradient})`} />
      <g stroke="var(--ink)" strokeLinecap="round" strokeWidth="2.1">
        <path d="M2.8 25.3H29.2" opacity=".88" />
        <path d="M8.6 30H23.4" opacity=".45" />
      </g>
    </>
  )
}

function Blush() {
  const gradient = useId().replaceAll(":", "")
  const tile =
    "M8 0H24Q32 0 32 8V24Q32 32 24 32H8Q0 32 0 24V8Q0 0 8 0Z" +
    "M6 7H10.5V11.5H15V16H17V11.5H21.5V7H26V25H21.5V16H18.25V20.5H13.75V16H10.5V25H6Z"
  return (
    <>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2=".65" y2="1">
          <stop stopColor="white" stopOpacity=".34" />
          <stop offset="1" stopColor="white" stopOpacity=".06" />
        </linearGradient>
      </defs>
      <path d={tile} fillRule="evenodd" fill="currentColor" />
      <path d={tile} fillRule="evenodd" fill={`url(#${gradient})`} />
    </>
  )
}

const marks = { rose: Rose, hot: Hot, blush: Blush }

export function Logo({ logo, size = 32 }: { logo: Look; size?: number }) {
  const Mark = marks[logo]
  return (
    <svg
      className="morn-logo shrink-0"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      data-mark={logo}
    >
      <Mark />
    </svg>
  )
}
