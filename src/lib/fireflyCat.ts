import * as T from "three"
import type { PetModel } from "./engine"
import cat from "../../companion/firefly-cat.json"

function view(data: string) {
  return new DataView(Uint8Array.from(atob(data), ch => ch.charCodeAt(0)).buffer)
}

// Local vertices and a looping bone track are shared with Companion.
// Positions are relative to the head pivot, not the player's world position.
export function fireflyCat(head: T.Group, model: PetModel = cat) {
  const root = new T.Group()
  root.position.y = 8.45
  head.add(root)
  const tracks = model.parts.map(part => {
    const v = view(part.data), q = view(part.faces), frames = view(part.track)
    const geometry = new T.BufferGeometry()
    const p: number[] = [], n: number[] = [], c: number[] = [], indices: number[] = []
    const color = new T.Color()
    for (let i = 0; i < v.byteLength; i += 12) {
      for (let k = 0; k < 3; k++) {
        p.push(v.getInt16(i + k*2, true) / 2048)
        n.push(v.getInt8(i + 6 + k) / 127)
      }
      color.setRGB(v.getUint8(i+9)/255, v.getUint8(i+10)/255, v.getUint8(i+11)/255, T.SRGBColorSpace)
      c.push(color.r, color.g, color.b)
    }
    for (let i = 0; i < q.byteLength; i += 8) {
      const a = q.getUint16(i,true), b = q.getUint16(i+2,true)
      const d = q.getUint16(i+4,true), e = q.getUint16(i+6,true)
      indices.push(a,b,d)
      if (d !== e) indices.push(a,d,e)
    }
    geometry.setAttribute("position", new T.Float32BufferAttribute(p, 3))
    geometry.setAttribute("normal", new T.Float32BufferAttribute(n, 3))
    geometry.setAttribute("color", new T.Float32BufferAttribute(c, 3))
    geometry.setIndex(indices)
    const material = part.light ? new T.MeshBasicMaterial({vertexColors:true, toneMapped:false})
      : new T.MeshStandardMaterial({vertexColors:true, roughness:.85})
    const mesh = new T.Mesh(geometry,material)
    mesh.name = part.name
    mesh.matrixAutoUpdate = false
    root.add(mesh)
    const count = frames.byteLength / 24
    return (time: number) => {
      const frame = time * model.fps, a = Math.floor(frame), t = frame - a
      const from = a % count * 24, to = (a + 1) % count * 24
      for (let i = 0; i < 12; i++) {
        const x = frames.getInt16(from + 2*i,true), y = frames.getInt16(to + 2*i,true)
        mesh.matrix.elements[(i%4)*4 + Math.floor(i/4)] = (x + (y-x)*t) / 1000
      }
      mesh.matrixWorldNeedsUpdate = true
    }
  })
  return {root, pose: (time: number) => { for (const track of tracks) track(time) }}
}
