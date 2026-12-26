import * as THREE from "three"
import type { PlayerObject } from "skinview3d"
import { accessories } from "./cosmetics"

// Batch the lit pixels of a piece into a single draw call. The origin of a
// wing is its shoulder joint so its tip travels farther than its base.
function piece(image: ImageData, wing: boolean) {
  const { width, height, data } = image
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.015,1.015,.55),
    new THREE.MeshStandardMaterial({ metalness: .1, roughness: .76 }), width * height)
  let count = 0
  const matrix = new THREE.Matrix4()
  for (let n = 0; n < width * height; n++) {
    const at = n*4
    if (data[at+3]! < 128) continue
    const x = n % width + .5 - (wing ? 0 : width / 2)
    const y = (wing ? 0 : height) - Math.floor(n/width) - .5
    mesh.setMatrixAt(count, matrix.makeTranslation(x,y,0))
    mesh.setColorAt(count++,new THREE.Color().setRGB(data[at]! / 255, data[at+1]! / 255, data[at+2]! / 255, THREE.SRGBColorSpace))
  }
  mesh.count = count
  return mesh
}

export function dressStage(player: PlayerObject, redraw: () => void) {
  let hat: ReturnType<typeof piece> | undefined
  const pair: ReturnType<typeof piece>[] = []
  let revision = 0
  function clear() {
    revision++
    if (hat) pair.push(hat)
    for (const mesh of pair) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
    hat = undefined
    pair.length = 0
  }
  async function load(canvas: HTMLCanvasElement) {
    clear()
    const ticket = revision
    const ctx = canvas.getContext("2d")!
    const { crest, wing } = accessories(ctx)
    if (crest) {
      hat = piece(ctx.getImageData(24,0,16,8),false)
      hat.position.y = 8
      player.skin.head.add(hat)
    }
    if (!wing) return
    const image = new Image()
    image.src = wing
    await image.decode()
    if (ticket !== revision || image.width !== 20 || image.height !== 16) return
    const scratch = document.createElement("canvas")
    scratch.width=20; scratch.height=16
    const pixels = scratch.getContext("2d")!
    pixels.drawImage(image,0,0)
    const texture = pixels.getImageData(0,0,20,16)
    for (const side of [-1,1]) {
      const mesh = piece(texture,true)
      mesh.position.set(2 * side,8,-2.6)
      mesh.scale.x = side
      pair.push(mesh)
      player.skin.body.add(mesh)
    }
    redraw()
  }
  function animate(t: number, active: boolean) {
    const flap = .81 + (active ? .26 : .14) * Math.sin(t * (active ? 4.6 : 2.2))
    for (const mesh of pair) mesh.rotation.y = mesh.scale.x * flap
  }
  return { load, clear, animate, get extended() { return Boolean(hat || pair.length) } }
}
