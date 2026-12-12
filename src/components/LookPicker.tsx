import { looks, type Look } from "../lib/desktop"
import { useUi } from "../lib/store"
import { Logo } from "./Logo"

const titles: Record<Look, string> = { rose: "Rose", hot: "Hot", blush: "Blush" }

export function LookPicker() {
  const appearance = useUi((state) => state.appearance)
  const setLook = useUi((state) => state.setLook)
  return (
    <aside className="picker" aria-labelledby="picker-title">
      <h2 id="picker-title">Pick your look</h2>
      <p>Logo, then pink.</p>
      <div className="logo-options grid grid-cols-3" role="group" aria-label="Logo">
        {looks.map((logo) => (
          <button
            key={logo}
            className="logo-option grid place-items-center"
            aria-label={`${titles[logo]} logo`}
            aria-pressed={appearance.logo === logo}
            onClick={() => setLook({ logo, accent: appearance.accent })}
          >
            <Logo logo={logo} size={27} />
          </button>
        ))}
      </div>
      <div className="accent-options grid grid-cols-3" role="group" aria-label="Accent colour">
        {looks.map((accent) => (
          <button
            key={accent}
            className={`colour-option swatch-${accent}`}
            aria-pressed={appearance.accent === accent}
            onClick={() => setLook({ logo: appearance.logo, accent })}
          >
            {titles[accent]}
          </button>
        ))}
      </div>
    </aside>
  )
}
