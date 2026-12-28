import { describe, expect, it } from "vitest"
import { paidEmotes, ownsEmote } from "./emoteShop"

describe("Premium emotes",()=>{
  it("keeps stable offer IDs and prices separate from cosmetics",()=>{
    expect(paidEmotes.map(x=>[x.id,x.price])).toEqual([[1008,100],[1009,125],[1010,175],[1011,200]])
  })
  it("honours individual emote ownership and rejects unknown IDs",()=>{
    for(const x of paidEmotes)expect(ownsEmote(x.id)).toBe(false)
    expect(paidEmotes.map(x=>ownsEmote(x.id,5))).toEqual([true,false,true,false])
    expect(ownsEmote(38,15)).toBe(false)
    expect(ownsEmote(1012,15)).toBe(false)
  })
})
