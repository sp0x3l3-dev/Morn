import { it, expect, vi } from "vitest"
import { Mesh, Texture, TextureLoader, Vector3 } from "three"
import { PlayerObject } from "skinview3d/libs/model.js"
import { paintCapeAtlas } from "./capeAtlas"
import { createCapeMotion } from "./capeMotion"
import { closet } from "./locker"
import { posePlayer, samplePose, tailorCape } from "./skinMotion"
import { buildLook } from "./studioStage"

it("keeps the 160 × 256 outer print at native resolution", () => {
  const image = { width: 160, height: 256 } as HTMLImageElement
  const ctx = { drawImage: vi.fn(), imageSmoothingEnabled: true }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  paintCapeAtlas(canvas, image)
  expect([canvas.width, canvas.height, ctx.imageSmoothingEnabled]).toEqual([1024, 512, false])
  expect(ctx.drawImage.mock.calls).toEqual([
    [image, 16, 16], [image, 192, 16],
    [image, 0, 0, 1, 256, 0, 16, 16, 256], [image, 159, 0, 1, 256, 176, 16, 16, 256],
    [image, 0, 0, 160, 1, 16, 0, 160, 16], [image, 0, 255, 160, 1, 176, 0, 160, 16],
  ])
})

it("trails after a stop and settles at the same rate at 20 and 80 fps", () => {
  const coarse = createCapeMotion(), fine = createCapeMotion()
  for (let tick = 0; tick < 100; tick++) {
    const stride = tick > 0 && tick <= 50 ? 1 : 0
    const rows = coarse(tick / 20, stride)
    if (tick > 0) for (let i = 3; i > 0; i--) fine((tick - i / 4) / 20, stride)
    const other = fine(tick / 20, stride)
    expect(rows[0]).toEqual({y: 0, z: 0})
    for (let i = 1; i <= 16; i++) {
      const a = rows[i-1]!, b = rows[i]!
      expect(Math.hypot(b.y-a.y, b.z-a.z)).toBeCloseTo(1, 6)
      expect(b.z).toBeCloseTo(other[i]!.z, 4)
    }
    if (tick === 51) expect(rows[16]!.z).toBeLessThan(-8)
    if (tick === 80) expect(rows[16]!.z).toBeCloseTo(-1.72, 1)
  }
  expect(coarse(20, 1, true)).toEqual(coarse(30, 0, true))
})

function vertices(mesh: Mesh) {
  const position = mesh.geometry.getAttribute("position")
  return Array.from({length: position.count}, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
}

it("matches the Minecraft and import mesh for every Locker and creator cape", () => {
  const texture = vi.spyOn(TextureLoader.prototype, "load").mockImplementation(() => new Texture())
  const ids = closet.flatMap((item, index) => item.group === "Cloaks" ? [index] : [])
  try {
    for (const id of [...ids, -1]) {
      const player = new PlayerObject()
      const wave = tailorCape(player.cape.cape)
      const look = buildLook(player, () => {})
      if (id === -1) look.mount([], {image: "creator", glow: "moon"})
      else look.mount([id])
      const lining = player.skin.body.children.at(-1)!.children[0] as Mesh
      for (const tick of [0, 2, 4, 8, 10, 14, 18]) {
        const t = tick / 20
        const pose = samplePose(tick > 0 && tick < 10 ? "Walk" : "Idle", t)
        posePlayer(player, pose, t)
        wave(t, pose.cape)
        look.pose(t, pose)
        player.updateMatrixWorld(true)
        const a = vertices(player.cape.cape), b = vertices(lining)
        expect(a.length).toBe(b.length)
        expect(a.every(v => b.some(w => v.distanceToSquared(w) < 1e-9))).toBe(true)
      }
      look.reset()
    }
  } finally {
    texture.mockRestore()
  }
})
