import catalog from "../../companion/dances.json"
import type { PlayerObject } from "skinview3d"
import { BufferGeometry, Vector3, Float32BufferAttribute, BoxGeometry, type Mesh } from "three"

export const motions = ["Idle", "Walk", "Wave", "Dance"] as const
export type Motion = typeof motions[number] | number
export type Pose = ReturnType<typeof samplePose>

export function samplePose(mode: Motion, t: number) {
  const { sin, cos, abs } = Math
  if (typeof mode === "number" && catalog[mode]) {
    const frames = catalog[mode].poses
    const tick = t * 20 % frames.at(-1)![0]!
    const next = frames.findIndex(frame => frame[0]! > tick)
    const a = frames[next-1]!, b = frames[next]!
    const blend = (tick-a[0]!)/(b[0]!-a[0]!)
    const q = blend < .5 ? 2*blend*blend : 1 - 2*(1-blend)**2
    const angle = (n:number) => (a[n]! + (b[n]!-a[n]!)*q) * Math.PI/180
    const extension=(hip:number,knee:number)=>6*(cos(angle(hip))+cos(angle(hip)+angle(knee)))
    const drop=Math.max(0,12-Math.max(extension(7,11),extension(8,12)))
    return {
      rightElbow:angle(9),leftElbow:angle(10),rightKnee:angle(11),leftKnee:angle(12),
      hitRight:angle(14)*180/Math.PI,hitLeft:angle(15)*180/Math.PI,
      yaw:angle(13), roll:0, x:0, y:drop>2 ? 2-drop : 0, headX:-angle(5), headY:-angle(6), armX:0,
      rightLift:angle(2), leftLift:angle(4), rightReach:angle(1), leftReach:angle(3),
      legX:0, rightStep:angle(7), leftStep:angle(8), legZ:0, cape:.26 + .07*sin(5*t),
    }
  }
  const stride = mode === "Walk" ? sin(5.4 * t) : 0
  const wave = mode === "Wave" ? 1 : 0
  const dancing = mode === "Dance" ? 1 : 0
  const beat = 5.7 * t
  const sway = dancing * sin(beat)
  const bounce = dancing * (1 - cos(beat * 2)) / 2
  const rest = 0.105 + 0.037 * sin(t * 2.1)
  return {
    rightElbow:0,leftElbow:0,rightKnee:0,leftKnee:0,hitRight:0,hitLeft:0,
    yaw: sway * 0.26,
    roll: -0.04 * sway,
    x: 1.22 * sway,
    y: 0.8 * bounce + 0.45 * stride ** 2,
    headX: -0.045 + 0.047 * sin(1.9 * t) + 0.16 * bounce,
    headY: 0.13 * sin(t * 1.05) + 0.13 * wave - 0.23 * sway,
    armX: 0.045 * cos(t * 1.6) + 0.66 * stride,
    rightLift: -wave * (2.35 + 0.27 * sin(t * 7.9)) - dancing * (1.12 + 0.87 * sway) - rest,
    leftLift: dancing * (1.12 - 0.87 * sway) + rest,
    rightReach: wave * -0.45 - dancing * (0.54 + 0.34 * cos(beat)),
    leftReach: -dancing * (0.54 - 0.34 * cos(beat)),
    rightStep: 0, leftStep: 0, legX: 0.59 * stride,
    legZ: 0.12 * sway,
    cape: 0.2 + 0.052 * sin(t * 2.3) + (mode === "Walk" ? 0.37 : 0) + 0.15 * abs(stride) + 0.34 * bounce,
  }
}

export function posePlayer(player: PlayerObject, p: Pose, yaw: number) {
  const { skin, cape } = player
  player.rotation.set(0, yaw + p.yaw, p.roll, "YXZ")
  player.position.set(0, p.y, 0)
  player.translateX(p.x)
  skin.head.rotation.set(p.headX, p.headY, -p.roll)
  skin.rightArm.rotation.set(p.armX + p.rightReach, 0, p.rightLift, "ZXY")
  skin.leftArm.rotation.set(-p.armX + p.leftReach, 0, p.leftLift, "ZXY")
  skin.rightLeg.rotation.set(p.rightStep || -p.legX, 0, p.legZ - 0.025)
  skin.leftLeg.rotation.set(p.leftStep || p.legX, 0, p.legZ + 0.025)
  cape.rotation.x = p.cape
}

// Subdivide the original cape without changing the six UV islands of its atlas.
// Integrating row angles down the cloth keeps its length fixed at the shoulders.
export function tailorCape(mesh: Mesh) {
  const original = mesh.geometry
  const panel = new BoxGeometry(10, 16, 1, 6, 16, 1)
  const uv = panel.getAttribute("uv")
  const source = original.getAttribute("uv")
  const at = (face: number, corner: number) => 4 * face + corner
  const index = panel.index!
  for (const [face, group] of panel.groups.entries()) {
    const vertices = new Set<number>()
    for (let k = group.start; k < group.start + group.count; k++) vertices.add(index.getX(k))
    for (const k of vertices) {
      const u = uv.getX(k), v = 1 - uv.getY(k)
      const blend = (a: number, b: number, c: number) => a + (b - a) * u + (c - a) * v
      uv.setXY(k,
        blend(source.getX(at(face, 0)), source.getX(at(face, 1)), source.getX(at(face, 2))),
        blend(source.getY(at(face, 0)), source.getY(at(face, 1)), source.getY(at(face, 2))))
    }
  }
  original.dispose()
  mesh.geometry = panel
  const position = panel.getAttribute("position")
  const rows = Array.from({ length: 17 }, () => [] as { k: number; x: number; z: number }[])
  for (let k = 0; k < position.count; k++) {
    rows[Math.round(8 - position.getY(k))]!.push({ k, x: position.getX(k), z: position.getZ(k) })
  }
  return (t: number, lift: number) => {
    let y = 8, z = 0
    for (let row = 0; row <= 16; row++) {
      const d = row / 16
      const angle = d * (0.17 + (0.17 + lift * 0.22) * Math.sin(4.5 * t - d * 5))
      const cs = Math.cos(angle), sn = Math.sin(angle)
      if (row > 0) { y -= cs; z += sn }
      for (const point of rows[row]!) {
        const ripple = d * d * 0.56 * Math.sin(point.x * 0.64 + 3.7 * t - d * 4)
        position.setXYZ(point.k, point.x, y + point.z * sn, z + point.z * cs + ripple)
      }
    }
    position.needsUpdate = true
    panel.computeVertexNormals()
  }
}

// Turn each painted outer-layer pixel into a shallow box. Preserve the source UV
// centers, including reversed faces and the narrower sleeves of Slim skins.
export function raisedLayer(source: Mesh, rgba: Uint8ClampedArray) {
  const box = source.geometry
  const points = box.getAttribute("position"), normals = box.getAttribute("normal")
  const uv = box.getAttribute("uv")
  const positions: number[] = [], samples: number[] = [], indices: number[] = []
  for (let f = 0; f < 24; f += 4) {
    const point = (i: number) => new Vector3().fromBufferAttribute(points, f + i).multiply(source.scale)
    const origin = point(0)
    const col = point(1).sub(origin), row = point(2).sub(origin)
    const normal = new Vector3().fromBufferAttribute(normals, f)
    const du = uv.getX(f+1)-uv.getX(f), dv = uv.getY(f+2)-uv.getY(f)
    const w = Math.round(Math.abs(du)*64), h = Math.round(Math.abs(dv)*64)
    if (!w || !h) continue
    col.divideScalar(w); row.divideScalar(h)
    const alpha = (x: number, y: number) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return 0
      const u = uv.getX(f) + du*(x+.5)/w, v = uv.getY(f)+dv*(y+.5)/h
      return rgba[4*(Math.floor(u*64)+64*Math.floor((1-v)*64))+3]
    }
    for (let x=0;x<w;x++) for (let y=0;y<h;y++) {
      if (!alpha(x,y)) continue
      const u = uv.getX(f) + du*(x+.5)/w, v = uv.getY(f)+dv*(y+.5)/h
      const start = origin.clone().addScaledVector(col,x).addScaledVector(row,y)
      const corners = [start, start.clone().add(row), start.clone().add(row).add(col), start.clone().add(col)]
      const front = corners.map(p => p.clone().addScaledVector(normal,.23))
      const rear = corners.map(p => p.clone().addScaledVector(normal,-.42))
      function quad(a:Vector3,b:Vector3,c:Vector3,d:Vector3) {
        const b0 = positions.length / 3
        for (const p of [a,b,c,d]) { positions.push(p.x,p.y,p.z); samples.push(u,v) }
        indices.push(b0,b0+1,b0+2,b0,b0+2,b0+3)
      }
      quad(front[0]!,front[1]!,front[2]!,front[3]!)
      // Edges between solid pixels on the same UV face can never be seen.
      const neighbors = [alpha(x-1,y), alpha(x,y+1), alpha(x+1,y), alpha(x,y-1)]
      for(let j=0;j<4;j++) {
        if (neighbors[j] === 255) continue
        const next = (j+1)%4
        quad(front[j]!,rear[j]!,rear[next]!,front[next]!)
      }
    }
  }
  const result = new BufferGeometry()
  result.setAttribute("position", new Float32BufferAttribute(positions, 3))
  result.setAttribute("uv", new Float32BufferAttribute(samples, 2))
  result.setIndex(indices)
  result.computeVertexNormals()
  return result
}
