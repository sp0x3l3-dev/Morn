import { Sphere, Vector3, type BufferGeometry } from "three"

// The visible face of a 22 x 17 cape texture spans ten by sixteen skin pixels.
// Positions are relative to the shoulder seam, with the back towards negative Z.
export const capeWidth = 10, capeLength = 16, capeDepth = .4, capeAnchor = 2.72
const clamp = (x:number, low:number, high:number) => Math.max(low, Math.min(high, x))

// Keep the spring rates and waves in sync with Companion's CapeMotion.java.
// Each strip responds more slowly than the one above it, even after a stop.
export function createCapeMotion() {
  const pitch = new Float64Array(capeLength), speed = new Float64Array(capeLength)
  let last = NaN, movement = 0
  return (seconds:number, stride:number, reduced=false) => {
    const time = reduced ? 0 : seconds * 20
    const effort = reduced ? 0 : clamp(stride, 0, 1)
    const dt = time - last
    const reset = reduced || !Number.isFinite(dt) || dt < 0 || dt > 5
    const steps = reset ? 1 : Math.ceil(dt * 8)
    const step = reset || !steps ? 0 : dt / steps
    for (let n = 1; n <= steps; n++) {
      const tick = reset ? time : last + n * step
      movement = reset ? effort : movement + (effort - movement) * (1 - Math.exp(-step * .43))
      for (let i = 0; i < capeLength; i++) {
        const u = i / (capeLength - 1)
        const bend = (.045 + .48 * movement) * u
        const wave = (.009 + .18 * movement) * u * Math.sin(tick * .36 - u * 7.6)
        const ripple = .03 * movement * u * Math.sin(tick * .6 - u * 12.4)
        const wanted = clamp(.13 + .88 * movement - bend + wave + ripple, .04, 1.38)
        const frequency = 2.1 - 1.42 * u
        speed[i] = reset ? 0 : speed[i]! + step * frequency * ((wanted - pitch[i]!) * frequency - 1.7 * speed[i]!)
        pitch[i] = reset ? wanted : clamp(pitch[i]! + speed[i]! * step, .04, 1.38)
      }
    }
    last = time
    const rows = [{y:0, z:0}]
    for (const angle of pitch) {
      const row = rows[rows.length-1]!
      rows.push({y:row.y-Math.cos(angle), z:row.z-Math.sin(angle)})
    }
    return rows
  }
}

export function capeCurve(seconds:number, stride:number) {
  return createCapeMotion()(seconds, stride)
}

// Offset both sides along the local normal. The texture, lining and glow all
// follow the same centerline, including skinview3d's Y-flipped cape mesh.
export function bendCloth(geometry:BufferGeometry, depth:number, flipped=false) {
  const vertex = geometry.getAttribute("position")
  const original = vertex.clone()
  geometry.boundingSphere = new Sphere(new Vector3(0, 0, 0), 18)
  const direction = flipped ? -1 : 1
  return (rows:ReturnType<typeof capeCurve>) => {
    for (let i=0; i<vertex.count; i++) {
      const index = Math.round(capeLength/2 - original.getY(i))
      const row = rows[index]!, before = rows[Math.max(0,index-1)]!, after = rows[Math.min(capeLength,index+1)]!
      const angle = Math.atan2(before.z-after.z,before.y-after.y)
      const offset = direction * original.getZ(i) + depth
      vertex.setXYZ(i, original.getX(i), row.y-offset*Math.sin(angle), direction*(row.z+offset*Math.cos(angle)))
    }
    vertex.needsUpdate = true
    geometry.computeVertexNormals()
  }
}
