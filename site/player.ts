// Share the actual Locker rig, cloak meshes, bend and player pose with Morn.
// Rendering is on demand: idle pages don't run an animation loop.
import * as T from "three"
import { PlayerObject } from "skinview3d"
import { loadSkinToCanvas } from "skinview-utils"
import { buildLook } from "../src/lib/studioStage"
import { posePlayer, samplePose } from "../src/lib/skinMotion"
import { cloth } from "../src/lib/locker"

// Pinned public slim skin of _sp0x3l_ from textures.minecraft.net.
// PNG SHA-256: 2526fc7355dc3220890bf3acba94e67d5b58d8831c84d5c8aed62ed258b079a9
const skin = "data:image/png;base64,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"

export async function mount(output: HTMLCanvasElement, frame?: HTMLCanvasElement) {
  const image = new Image()
  image.src = skin
  await image.decode()
  const renderer = new T.WebGLRenderer({ alpha:true, antialias:true, powerPreference:"low-power" })
  const ctx = output.getContext("2d")!
  renderer.setSize(output.width,output.height,false)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28,output.width/output.height,.5,220)
  camera.position.set(0,frame ? 9 : 3,76)
  camera.lookAt(0,0,0)
  const player = new PlayerObject()
  player.backEquipment = null
  function applySkin(source: HTMLImageElement, variant: "classic" | "slim") {
    const pixels = document.createElement("canvas")
    loadSkinToCanvas(pixels, source)
    const map = new T.CanvasTexture(pixels)
    map.magFilter = map.minFilter = T.NearestFilter
    map.colorSpace = T.SRGBColorSpace
    map.generateMipmaps = false
    const previous = player.skin.map
    player.skin.map = map
    player.skin.modelType = variant === "slim" ? "slim" : "default"
    player.skin.setOuterLayerVisible(true)
    previous?.dispose()
  }
  applySkin(image, "slim")
  scene.add(player,new T.HemisphereLight(0xfffaff,0xd2c7ea,1.8))
  const sun = new T.DirectionalLight(0xfff3e4,1.6)
  sun.position.set(8,20,14)
  const rim = new T.DirectionalLight(0xffbacd,1.5)
  rim.position.set(-8,7,-9)
  scene.add(sun,rim)

  const pose = samplePose("Idle",1.25)
  let angle = Math.PI + (frame ? .32 : .48)
  const look = buildLook(player,render)
  const custom = frame && new T.CanvasTexture(frame)
  if (custom) {
    custom.colorSpace = T.SRGBColorSpace
    custom.magFilter = custom.minFilter = T.NearestFilter
    custom.generateMipmaps = false
  }
  function render() {
    if (custom) custom.needsUpdate = true
    posePlayer(player,pose,angle)
    look.pose(1.25,pose)
    renderer.render(scene,camera)
    ctx.clearRect(0,0,output.width,output.height)
    ctx.drawImage(renderer.domElement,0,0)
  }
  let ticket = 0
  async function wear(index:number) {
    const turn = ++ticket
    const source = new Image()
    source.src = cloth(index)
    await source.decode()
    if(turn !== ticket) return
    look.mount([index],"Idle")
    // The print plane is the only unlit, mapped surface in a Locker cloak.
    player.skin.body.traverse(mesh=>{
      if (mesh instanceof T.Mesh && mesh.material instanceof T.MeshBasicMaterial && mesh.material.map) {
        if (custom) mesh.material.map = custom
        else {
          mesh.material.map.image = source
          mesh.material.map.needsUpdate = true
        }
      }
    })
    render()
    output.dataset.cloak = String(index)
  }
  await wear(0)
  let pointer: number | null = null, start = 0
  output.onpointerdown = e => {
    if (e.button !== 0 || pointer !== null) return
    pointer = e.pointerId
    output.setPointerCapture(pointer)
    start = e.clientX
  }
  output.onpointermove = e => {
    if (e.pointerId !== pointer) return
    angle += (e.clientX - start)*.016
    start = e.clientX
    render()
  }
  output.onlostpointercapture = () => { pointer = null }
  function back() {angle = Math.PI;render()}
  output.tabIndex=0
  output.onkeydown = e => {
    if(e.key === "Home") back()
    else if(e.key === "ArrowLeft" || e.key === "ArrowRight"){
      angle += (e.key === "ArrowLeft" ? -1 : 1) * Math.PI/8
      render()
    } else return
    e.preventDefault()
  }
  renderer.domElement.addEventListener("webglcontextrestored",render)
  async function setSkin(blob: Blob, variant: "classic" | "slim", signal: AbortSignal) {
    const url = URL.createObjectURL(blob)
    try {
      const source = new Image()
      source.src = url
      await source.decode()
      if (signal.aborted) throw new DOMException("Lookup cancelled", "AbortError")
      if (source.naturalWidth !== 64 || ![32,64].includes(source.naturalHeight)) {
        throw Error("Invalid Minecraft skin size")
      }
      applySkin(source, variant)
      render()
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  function resetSkin() { applySkin(image, "slim"); render() }
  return {render,back,wear,setSkin,resetSkin}
}
