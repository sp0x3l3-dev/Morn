export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} className="morn-logo" viewBox="0 0 32 32" aria-hidden="true">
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
    </svg>
  )
}
