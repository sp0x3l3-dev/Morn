import { describe, expect, it } from "vitest"
import { emotePreviews, previewClip, sampleEmote } from "./emotePreview"
import { paidEmotes } from "./emoteShop"

describe("Guest emote previews",()=>{
  it("contains every free and premium game timeline, without requiring ownership",()=>{
    expect(emotePreviews).toHaveLength(36)
    expect(paidEmotes.every(offer=>previewClip(offer.id)?.name===offer.name)).toBe(true)
    expect(previewClip(1000)?.name).toBe("Hello!")
    expect(previewClip(1036)).toBeUndefined()
  })
  it("matches the game keyframes, smoothstep and blend boundaries",()=>{
    const clip=previewClip(1000)!
    expect(sampleEmote(clip,0).angles.every(n=>n===0)).toBe(true)
    const pose=sampleEmote(clip,8/20)
    expect(pose.angles[4]).toBeCloseTo(-145*Math.PI/180)
    expect(sampleEmote(clip,clip.duration/20).finished).toBe(true)
    expect(sampleEmote(clip,clip.duration/20).angles.every(n=>n===0)).toBe(true)
    const loop=previewClip(1002)!
    expect(sampleEmote(loop,1).angles).toEqual(sampleEmote(loop,3).angles)
    for(const c of emotePreviews)for(let t=0;t<c.duration/20;t+=.05)
      expect(sampleEmote(c,t).angles.every(Number.isFinite)).toBe(true)
  })
})
