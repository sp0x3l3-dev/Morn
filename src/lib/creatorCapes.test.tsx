import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { moonOpacity } from "./skinMotion"
import { CreatorCapes } from "../components/CreatorCapes"

function card(points: number, owned = false, equipped = false, signedIn = true, disabled = false, catEquipped = false) {
  const rewards = { id: "reward", points, owned, cost: 300, daily: 10 }
  const noop = () => {}
  return renderToStaticMarkup(<CreatorCapes signedIn={signedIn} rewards={rewards}
    equipped={equipped} disabled={disabled} signIn={noop} unlock={noop} toggle={noop}
    catEquipped={catEquipped} toggleCat={noop} preview={noop}/>)
}

describe("Creator capes", () => {
  it("loops the moon smoothly and holds steady for reduced motion", () => {
    expect(moonOpacity(0, false)).toBeCloseTo(0.2)
    expect(moonOpacity(1.6, false)).toBeCloseTo(1)
    expect(moonOpacity(3.2, false)).toBeCloseTo(moonOpacity(0, false))
    for (const t of [0, 0.8, 1.6, 3.2]) expect(moonOpacity(t, true)).toBe(0.6)
    expect(card(300)).toContain('class="creator-moon"')
  })
  it("offers a guest preview without showing cached account data", () => {
    const html = card(60, true, true, false)
    expect(html).toContain("VidavAFK")
    expect(html).toContain("Sign in to earn coins")
    expect(html).not.toMatch(/60 coins|Equipped|Unequip|Unlock for/)
  })
  it("only enables the unlock when affordable and idle", () => {
    expect(card(10)).toContain("29 more days")
    expect(card(50)).toContain("250 more coins needed")
    expect(card(299)).toContain("disabled")
    expect(card(290)).toContain("1 more day")
    expect(card(290)).toContain("disabled")
    expect(card(300)).toContain("Unlock for 300 coins")
    expect(card(300)).not.toContain("disabled")
    expect(card(310, false, false, true, true)).toContain("disabled")
  })
  it("shares one unlock but keeps independent selections", () => {
    expect(card(0)).toContain("Preview cat")
    expect(card(300)).not.toContain("Equip cat")
    expect(card(0,true,true)).toContain("Equip cat")
    const catOnly = card(0,true,false,true,false,true)
    expect(catOnly).toContain("Unequip cat")
    expect(catOnly).toContain("Equip cape")
    expect(catOnly).not.toContain("Unlock for")
  })
  it("offers equip and unequip without charging again", () => {
    expect(card(0, true)).toContain("Equip cape")
    expect(card(50, true, true)).toContain("Unequip cape")
    expect(card(50, true, true)).not.toContain("Unlock for")
  })
})
