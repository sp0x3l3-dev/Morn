import { PlayerObject } from "skinview3d"
import { dressStage } from "./accessoryStage"
import { forms, crests, plumes } from "./forms"
import { describe, expect, it } from "vitest"
import catalog from "../../src-tauri/emotes.json"
import { breakdown, dayStart, duration, type Session } from "./activity"
import { storeWing, extractWing } from "./cosmetics"
import { samplePose } from "./skinMotion"

describe("Local session history", () => {
  const now = new Date(2026, 11, 26, 12)
  const midnight = dayStart(now)
  const night: Session = {
    id: 1, name: "Sky", instance: "a", version: "1.21.11",
    loader: "Fabric", start: midnight - 300, seconds: 600, outcome: "closed",
  }
  it("counts both days without doubling a session which crosses midnight", () => {
    const week = breakdown([night], 7, now)
    expect(week.timeline.slice(-2).map(day => day.seconds)).toEqual([300, 300])
    expect(week.total).toBe(600)
    expect(week.active).toBe(2)
    expect(week.rows).toHaveLength(1)
    expect(breakdown([night], 1, now).ranking[0]?.seconds).toBe(300)
  })
  it("handles exact calendar boundaries and zero-length launches", () => {
    const result = breakdown([
      { ...night, seconds: 300 },
      { ...night, start: dayStart(now, 1) },
      { ...night, start: midnight, outcome: "crash", seconds: 0 },
    ], 1, now)
    expect(result.rows.map(row => row.outcome)).toEqual(["crash"])
    expect(result.total).toBe(0)
    expect(duration(result.total)).toBe("0m")
    expect(duration(21)).toBe("21s")
    expect(duration(3660)).toBe("1h 1m")
    expect(breakdown([], 30, now).timeline).toHaveLength(30)
  })
})

describe("Cosmetics and motion", () => {
  it.each([254, 255, 256, 510, 671])("round trips %i bytes of wing data without modifying the face", length => {
    const pixels = new Uint8ClampedArray(64 * 64 * 4).fill(255)
    const bytes = Uint8Array.from({ length }, (_, n) => n % 251)
    storeWing(pixels, bytes)
    expect(extractWing(pixels)).toEqual(bytes)
    for (let y = 8; y < 16; y++) {
      expect(pixels.slice((y * 64 + 8) * 4, (y * 64 + 16) * 4).every(v => v === 255)).toBe(true)
    }
    pixels[8 * 4 + 3] = 0
    expect(extractWing(pixels)).toBeUndefined()
  })
  it("rejects oversized artwork before touching the skin", () => {
    const pixels = new Uint8ClampedArray(64 * 64 * 4).fill(255)
    expect(() => storeWing(pixels, new Uint8Array(4096))).toThrow(/too large/)
    expect(pixels.every(v => v === 255)).toBe(true)
  })
  it("uses eight distinct loops with finite limb angles", () => {
    expect(new Set(catalog.map(item => item.slug)).size).toBe(8)
    const sequences = catalog.map(({ poses }, index) => {
      expect(poses[0]![0]).toBe(0)
      expect(poses.at(-1)!.slice(1)).toEqual(poses[0]!.slice(1))
      const samples = poses.map((pose, n) => {
        expect(pose).toHaveLength(9)
        if (n) expect(pose[0]!).toBeGreaterThan(poses[n - 1]![0]!)
        const frame = samplePose(index, pose[0]! / 20)
        expect(Object.values(frame).every(Number.isFinite)).toBe(true)
        expect(frame.rightReach).toBeCloseTo(pose[1]! * Math.PI / 180)
        return [frame.rightReach, frame.leftLift, frame.rightStep]
      })
      return JSON.stringify(samples)
    })
    expect(new Set(sequences).size).toBe(8)
  })
})

describe("Shared wardrobe geometry", () => {
  it("keeps the pivots inside the skull and upper back", () => {
    for (const id of ["horns","ears"]) {
      const [x,y,z] = forms[id]!.root
      expect(Math.max(Math.abs(x),Math.abs(z))).toBeLessThan(4)
      expect(y).toBeLessThan(8)
      expect(y).toBeGreaterThan(7)
    }
    for (const id of ["dusk","frost"]) {
      const [x,y,z] = forms[id]!.root
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(4)
      expect(y).toBeGreaterThan(-4)
      expect(y).toBeLessThan(0)
      expect(z).toBeGreaterThan(1.5)
      expect(z).toBeLessThan(2)
    }
    expect(forms.halo!.root[0]).toBe(0)
  })
  it("encodes every wearable in the companion mesh format", () => {
    expect([...crests.slice(1), ...plumes.slice(1)]).toEqual(["ears","halo","horns","dusk","frost"])
    for (const shape of Object.values(forms)) {
      expect(shape.faces.length).toBeGreaterThan(30)
      expect(shape.faces.flat(2).every(v=>Number.isFinite(v) && Math.abs(v)<32)).toBe(true)
    }
  })
})

describe("3D wardrobe placement", () => {
  it.each(["slim","default"] as const)("attaches to the animated %s skeleton without drifting", async model => {
    const avatar = new PlayerObject()
    avatar.skin.modelType = model
    const stage = dressStage(avatar, () => {})
    const head = avatar.skin.head, back = avatar.skin.body
    const marker = new Uint8ClampedArray([77,82,78,255, 1,3,2,255, 74,160,255,255])
    const canvas = { getContext: () => ({ getImageData: () => ({data: marker}) }) } as unknown as HTMLCanvasElement
    await stage.load(canvas)
    expect(head.children.filter(c => c.name === "horns").map(m=>m.position.x)).toEqual([-2.65,2.65])
    const wings = back.children.filter(c=>c.name==="wing")
    expect(wings).toHaveLength(2)
    const positions = wings.map(w=>w.position.clone())
    back.rotation.x = .7
    head.rotation.z = -.3
    stage.animate(2.5,true)
    expect(wings.map(w=>w.position)).toEqual(positions)
    expect(wings[0]!.rotation.y).toBe(-wings[1]!.rotation.y)
    marker[5]=2
    marker[6]=0
    await stage.load(canvas)
    expect(head.children.filter(c=>c.name==="halo")).toHaveLength(1)
    expect(head.getObjectByName("horns")).toBeUndefined()
    expect(back.getObjectByName("wing")).toBeUndefined()
    stage.clear()
    expect(stage.extended).toBe(false)
  })
})
