import { cardOptions, newYear, templates, validCard } from "./giftCards"
import { GiftDesigner } from "../components/GiftDesigner"
import { GiftCard } from "../components/GiftCard"
import type { CreatorBalance } from "./engine"
import { QueryClient } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { consumeCredit, RewardSummary } from "../components/DailyRewardCard"

const reward = { id: "bundle", points: 10, daily: 10, cost: 300, credited: true, owned: false }

it("shows each credit once and never grants coins from a popup", () => {
  const client = new QueryClient()
  const key = ["morn", "dailyPoints", "A", {}]
  const data = client.setQueryData<CreatorBalance>(key, reward)
  expect(consumeCredit(client, "B", data)).toBe(false)
  expect(consumeCredit(client, "", data)).toBe(false)
  expect(consumeCredit(client, "A", data)).toBe(true)
  expect(consumeCredit(client, "A", data)).toBe(false)
  expect(client.getQueryData<CreatorBalance>(key)).toEqual({ ...reward, credited: false })
  expect(consumeCredit(client, "A", client.getQueryData<CreatorBalance>(key))).toBe(false)
  const next = client.setQueryData<CreatorBalance>(key, { ...reward, points: 20 })
  expect(consumeCredit(client, "A", next)).toBe(true)
  client.clear()
})

it("shows real balances, progress and owned or affordable states", () => {
  const render = (points: number, owned = false) =>
    renderToStaticMarkup(<RewardSummary name="Player" balance={{ ...reward, points, owned }}/>)
  expect(render(10)).toContain("+10 coins")
  expect(render(10)).toContain("290 more coins")
  expect(render(300)).toContain("unlock the cape and cat for 300 coins")
  expect(render(310, true)).toContain("310 coins")
  expect(render(310, true)).not.toMatch(/progress|unlock the cape/)
})

it("keeps a New Year gift separate from daily coins and other live gifts", () => {
  const result = { ...reward, points: 85, gift: { coins: 75, newYear: 50 } }
  const html = renderToStaticMarkup(<RewardSummary name="Player" balance={result}/>)
  expect(html).toContain("Happy New Year!")
  expect(html).toContain("Welcome to 2027, Player!")
  expect(html).toContain("+50 coins")
  expect(html).toContain("+25 more coins from Morn")
  expect(html).toContain("+10 coins")
  expect(html).toContain("85 coins")
  expect(html).toContain("gift-burst")
  expect(html).not.toContain("+75 coins")
})

it("consumes an individual gift once even after today's daily credit", () => {
  const client = new QueryClient()
  const key = ["morn", "dailyPoints", "A", {}]
  const result = { ...reward, credited: false, points: 11, gift: { coins: 1, newYear: 0 } }
  const data = client.setQueryData<CreatorBalance>(key, result)
  expect(consumeCredit(client, "B", data)).toBe(false)
  expect(consumeCredit(client, "A", data)).toBe(true)
  expect(consumeCredit(client, "A", data)).toBe(false)
  expect(consumeCredit(client, "A", client.getQueryData<CreatorBalance>(key))).toBe(false)
  const html = renderToStaticMarkup(<RewardSummary name="Player" balance={result}/>)
  expect(html).toContain("A gift from Morn")
  expect(html).toContain("+1 coin")
  expect(html).not.toMatch(/Happy New Year|\+10 coins/)
  client.clear()
})

it("shows the actual deduction once without announcing a gift or a new daily credit", () => {
  const client = new QueryClient()
  const key = ["morn", "dailyPoints", "A", {}]
  const result = { ...reward, points: 0, removed: 8, credited: false }
  const data = client.setQueryData<CreatorBalance>(key, result)
  expect(consumeCredit(client, "A", data)).toBe(true)
  expect(consumeCredit(client, "A", client.getQueryData(key))).toBe(false)
  const html = renderToStaticMarkup(<RewardSummary name="Player" balance={result}/>)
  expect(html).toContain("Balance updated")
  expect(html).toContain("−8 coins")
  expect(html).toContain("0 coins")
  expect(html).not.toMatch(/Daily reward|A gift from Morn|\+10 coins/)
  const both = renderToStaticMarkup(<RewardSummary name="Player" balance={{...result, credited:true}}/>)
  expect(both).toContain("−8 coins")
  expect(both).toContain("+10 coins")
  client.clear()
})

it("previews the same local artwork that recipients see and safely substitutes their name", () => {
  for (const design of Object.values(templates)) {
    expect(validCard(design)).toBe(true)
    const gift = { coins: 80, design }
    const preview = renderToStaticMarkup(<GiftCard gift={gift} name="Alex" preview/>)
    const received = renderToStaticMarkup(<GiftCard gift={gift} name="Alex"/>)
    expect(preview).toEqual(received.replace(' id="daily-title"', ""))
    expect(received).toContain("+80 coins")
    expect(received).not.toContain("{player}")
    expect(received).not.toContain("https://")
  }
  const html = renderToStaticMarkup(<GiftCard name="Alex" gift={{ coins:1, design:{
    ...newYear, title:"Hello {player}", message:"<script>Text</script>"
  }}}/>)
  expect(html).toContain("Hello Alex")
  expect(html).toContain("+1 coin")
  expect(html).toContain("&lt;script&gt;")
  expect(html).not.toContain("<script>")
  expect(validCard({...newYear,title:"   "})).toBe(false)
  expect(validCard({...newYear,accent:"url(https://example.com)"})).toBe(false)
})

it("keeps separate cards and ordinary rewards when offline credits arrive together", () => {
  const gift = { coins: 101, newYear: 50, cards: [
    { design:newYear, coins:25 }, { design:{...newYear,title:"Welcome"}, coins:26 },
  ] }
  const html = renderToStaticMarkup(<RewardSummary name="Nova" balance={{...reward, gift}}/>)
  expect(html).toContain("Welcome to 2027, Nova!")
  expect(html).toContain("+25 coins")
  expect(html).toContain("Gift 1 of 3")
  expect(html).not.toContain("+101 coins")
  const designer = renderToStaticMarkup(<GiftDesigner design={newYear} disabled={false} amount="50"
    change={()=>undefined} setAmount={()=>undefined}/>)
  expect(designer).toContain("Live preview")
  expect(designer).toContain("Coins per player")
  expect(designer).not.toContain("Send to everyone")
  for (const art of cardOptions.art) {
    expect(renderToStaticMarkup(<GiftCard name="Alex" gift={{coins:5,design:{...newYear, art}}}/>)).toContain("card-art")
  }
})
