import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { CreatorCapes } from "../components/CreatorCapes"

function card(points: number, owned = false, equipped = false, signedIn = true, disabled = false) {
  const rewards = { id: "reward", points, owned, cost: 50, daily: 10 }
  const noop = () => {}
  return renderToStaticMarkup(<CreatorCapes signedIn={signedIn} rewards={rewards}
    equipped={equipped} disabled={disabled} signIn={noop} unlock={noop} toggle={noop}/>)
}

describe("Creator capes", () => {
  it("offers a guest preview without showing cached account data", () => {
    const html = card(60, true, true, false)
    expect(html).toContain("VidavAFK")
    expect(html).toContain("Sign in to earn points")
    expect(html).not.toMatch(/60 points|Equipped|Unequip|Unlock for/)
  })
  it("only enables the unlock when affordable and idle", () => {
    expect(card(10)).toContain("4 more days")
    expect(card(40)).toContain("1 more day")
    expect(card(40)).toContain("disabled")
    expect(card(50)).toContain("Unlock for 50 points")
    expect(card(50)).not.toContain("disabled")
    expect(card(60, false, false, true, true)).toContain("disabled")
  })
  it("offers equip and unequip without charging again", () => {
    expect(card(0, true)).toContain("Equip cape")
    expect(card(50, true, true)).toContain("Unequip cape")
    expect(card(50, true, true)).not.toContain("Unlock for")
  })
})
