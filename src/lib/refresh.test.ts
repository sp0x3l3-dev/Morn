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
