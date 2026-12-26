import { crests, plumes, marker, forms } from "./forms"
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


function sculpted(id: string, rgb: number) {
  const {faces} = forms[id]!
  const positions: number[] = [], colours: number[] = []
  const base = new THREE.Color(rgb)
  for (const [tone,a,b,c,d] of faces) {
    const shade = base.clone().lerp(new THREE.Color(tone>0 ? 0xfffaf8 : 0x09081b), Math.min(1,Math.abs(tone)))
    for (const [x,y,z] of [a,b,c,a,c,d]) {
      positions.push(x,y,-z)
      colours.push(shade.r,shade.g,shade.b)
    }
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute("position",new THREE.Float32BufferAttribute(positions,3))
  shape.setAttribute("color",new THREE.Float32BufferAttribute(colours,3))
  shape.computeVertexNormals()
  return new THREE.Mesh(shape,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,metalness:id==="dusk" ? .13 : .32,roughness:.45,
  }))
}

export function dressStage(player: PlayerObject, redraw: () => void) {
  let hat: ReturnType<typeof piece> | undefined
  const pair: ReturnType<typeof piece>[] = []
  const models: ReturnType<typeof sculpted>[] = []
  let revision = 0
  function clear() {
    revision++
    for (const mesh of models.splice(0)) {
      mesh.removeFromParent()
      mesh.material.dispose()
      mesh.geometry.dispose()
    }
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
    const data=ctx.getImageData(60,0,3,1).data
    const pixel=(i:number)=>(data[i]!<<16)+(data[i+1]!<<8)+data[i+2]!
    if (pixel(0)===marker && data[4]===1 && data[5]!<crests.length && data[6]!<plumes.length) {
      for (const [id,back] of [[crests[data[5]!],false],[plumes[data[6]!],true]] as const) {
        if (!id) continue
        const [x,y,z]=forms[id]!.root
        for (const side of id==="halo"?[1]:[-1,1]) {
          const mesh=sculpted(id,pixel(8))
          mesh.name=back?"wing":id
          mesh.scale.x=side
          mesh.position.set(side*x,y+(back?6:0),-z)
          const bone=back?player.skin.body:player.skin.head
          bone.add(mesh)
          models.push(mesh)
        }
      }
      redraw()
      return
    }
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
      mesh.position.set(1.7 * side,4.1,-2.15)
      mesh.scale.x = side
      pair.push(mesh)
      player.skin.body.add(mesh)
    }
    redraw()
  }
  function animate(t: number, active: boolean) {
    const flap = .81 + (active ? .26 : .14) * Math.sin(t * (active ? 4.6 : 2.2))
    for (const mesh of models) {
      if(mesh.name==="wing") mesh.rotation.y=mesh.scale.x*(.34+(.14+(active ? .1 : 0))*Math.sin(t*(active?4.6:2.2)))
      if(mesh.name==="halo") mesh.position.y=10.2+.16*Math.sin(t*2.7)
    }
    for (const mesh of pair) mesh.rotation.y = mesh.scale.x * flap
  }
  return { load, clear, animate, get extended() { return Boolean(hat || pair.length || models.length) } }
}
