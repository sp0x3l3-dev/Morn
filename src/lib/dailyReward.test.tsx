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
