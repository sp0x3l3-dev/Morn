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
