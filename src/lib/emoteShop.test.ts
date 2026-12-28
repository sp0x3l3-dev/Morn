import { describe, expect, it } from "vitest"
import { paidEmotes, ownsEmote } from "./emoteShop"

describe("Premium emotes",()=>{
  it("keeps stable offer IDs and prices separate from cosmetics",()=>{
    expect(paidEmotes.slice(0,4).map(x=>[x.id,x.price])).toEqual([[1008,100],[1009,125],[1010,175],[1011,200]])
  })
  it("honours individual emote ownership and rejects unknown IDs",()=>{
    for(const x of paidEmotes)expect(ownsEmote(x.id)).toBe(false)
    expect(paidEmotes.slice(0,4).map(x=>ownsEmote(x.id,5))).toEqual([true,false,true,false])
    expect(paidEmotes).toHaveLength(28)
    expect(paidEmotes.map(x=>x.id)).toEqual(Array.from({length:28},(_,i)=>1008+i))
    expect(ownsEmote(1035,1<<27)).toBe(true)
    expect(ownsEmote(1034,1<<27)).toBe(false)
    expect(ownsEmote(38,15)).toBe(false)
    expect(ownsEmote(1036,15)).toBe(false)
  })
})
