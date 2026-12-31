import type { PetModel } from "./engine"
import { fireflyCat } from "./fireflyCat"
import { buildLook } from "./studioStage"
import { closet, retainedItem } from "./locker"
import * as THREE from "three"
import { createStageLogo } from "./stageLogo"
import { PlayerObject } from "skinview3d"
import { loadCapeToCanvas, loadSkinToCanvas } from "skinview-utils"
import { paintCapeAtlas } from "./capeAtlas"
import { raisedLayer, moonOpacity, posePlayer, samplePose, tailorCape, type Motion, type Pose } from "./skinMotion"

export type ModelClothes = {
  gear?: number[]
  cat?: boolean
  petModel?: PetModel | null
  image: string
  variant: "classic" | "slim"
  cape: string | null
  capeGlow?: string | null
}
export type StageOptions = {
  motion: Motion
  paused: boolean
  spin: boolean
  reduced: boolean
  layers: boolean
}
export type SkinStage = ReturnType<typeof createStage>
const deckY = -16.25
const frontAngle = -0.32

function lit(color: number, light: number, shine = 0.38) {
  return new THREE.MeshStandardMaterial({
    color, emissive: light, metalness: shine, roughness: 0.34,
  })
}

function disc(r: number, color: number, alpha: number, ring: boolean) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tint: { value: new THREE.Color(color) }, strength: { value: alpha } },
    vertexShader: `varying vec2 tex;
      void main(){ tex=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 tex; uniform vec3 tint; uniform float strength;
      void main(){
        float d = length(tex);
        float falloff = ${ring ? "exp(-abs(d-0.68)*14.)" : "pow(max(0.,1.-d*d),3.)"};
        gl_FragColor = vec4(tint, strength*falloff);
        #include <colorspace_fragment>
      }`,
  })
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), material)
  plane.rotation.x = -Math.PI / 2
  return plane
}

function buildPodium(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.position.y = deckY
  scene.add(root)
  const layer = (top: number, bottom: number, height: number, y: number, material: THREE.Material) => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 112), material)
    band.position.y = y
    root.add(band)
  }
  const neon = new THREE.MeshBasicMaterial({ color: 0xff4d9b })
  layer(14.35, 13.45, 0.88, -1.48, lit(0x21182d, 0x100817))
  layer(14.38, 14.38, 0.26, -0.96, neon)
  layer(13.98, 14.42, 0.72, -0.46, lit(0x402e50, 0x190e20, 0.7))
  layer(13.72, 13.98, 0.15, -0.075, lit(0x503854, 0x281327, 0.22))
  function line(radius: number, width: number, color: number) {
    const rim = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius, 128), new THREE.MeshBasicMaterial({ color }))
    rim.rotation.x = -Math.PI / 2
    rim.position.y = 0.017
    root.add(rim)
  }
  line(13.61, 0.24, 0xff99ce)
  line(12.85, 0.07, 0xff5194)
  line(10.65, 0.08, 0xca548a)
  const arcs = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(11.94, 12.17, 32, 1, i * Math.PI / 2, 0.57), neon)
    arc.rotation.x = -Math.PI / 2
    arcs.add(arc)
  }
  arcs.position.y = 0.026
  root.add(arcs)
  const glow = disc(20, 0xff237f, 0.73, true)
  glow.position.y = 0.037
  const bounce = disc(26, 0xeb278d, 0.64, false)
  bounce.position.y = -2.05
  const shadow = disc(9, 0x11091b, 0.94, false)
  shadow.scale.set(1.4, 0.69, 1)
  shadow.position.y = 0.058
  root.add(glow, bounce, shadow)
  return { arcs, shadow }
}

function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xfffaff, 0xc3b9d8, 1.8))
  const key = new THREE.SpotLight(0xfff5ed, 2100, 98, Math.PI / 6.5, 0.68, 1.75)
  key.position.set(-7, 35, 27)
  key.target.position.set(0, -5, 0)
  scene.add(key, key.target)
  const rim = new THREE.DirectionalLight(0xff569a, 2.35)
  rim.position.set(-16, 12, -20)
  const fill = new THREE.DirectionalLight(0xabc7ff, 1.34)
  fill.position.set(14, 9, 10)
  scene.add(rim, fill)
  const halo = new THREE.PointLight(0xff4189, 690, 43, 1.7)
  halo.position.set(4, 11, -17)
  scene.add(halo)
}

function makeDust(scene: THREE.Scene) {
  const geometry = new THREE.BufferGeometry()
  const pts: number[] = []
  for (let i = 0; i < 82; i++) {
    pts.push(36 * Math.sin(i * 39.9), 25 * Math.sin(i * 12.9), -6 - (i * 17 % 18))
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3))
  const dust = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xffc3dc, transparent: true, opacity: 0.6, size: 0.44, depthWrite: false,
  }))
  scene.add(dust)
  return dust
}

async function readTexture(url: string, cape: boolean) {
  if (!url.startsWith("data:image/png;base64,")) throw Error("Invalid texture source")
  const image = new Image()
  image.src = url
  await image.decode()
  const data = document.createElement("canvas")
  if (cape && image.width === 80 && image.height === 128) {
    paintCapeAtlas(data, image)
  } else if (cape) loadCapeToCanvas(data, image)
  else loadSkinToCanvas(data, image)
  const texture = new THREE.CanvasTexture(data)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  return texture
}

export function createStage(canvas: HTMLCanvasElement, problem: (message: string) => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.setClearColor(0, 0)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(31, 1, 0.5, 220)
  camera.position.set(0, 11, 84)
  camera.lookAt(0, -1.65, 0)
  addLights(scene)
  const logo = createStageLogo()
  logo.mesh.material.color.setHex(0xbb8da5)
  const { arcs, shadow } = buildPodium(scene)
  const dust = makeDust(scene)
  const player = new PlayerObject()
  const look = buildLook(player,request)
  let gear:number[]=[]
  let pet: ReturnType<typeof fireflyCat> | undefined
  let petModel: PetModel | undefined
  const waveCape = tailorCape(player.cape.cape)
  // Share the moving vertices and UVs. Only opacity changes per frame.
  const glow = new THREE.Mesh(player.cape.cape.geometry, new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }))
  glow.visible = false
  player.cape.cape.add(glow)
  player.backEquipment = null
  player.visible = false
  scene.add(logo.mesh, player)
  let options: StageOptions = { motion: "Idle", paused: true, spin: false, reduced: false, layers: true }
  let dead = false, onScreen = true, lost = false
  let frame = 0, previous = 0, clock = 0, yaw = frontAngle, target = yaw
  let skinKey = "", capeKey = "", glowKey = "", skinVersion = 0, capeVersion = 0
  let dragging: { id: number; x: number } | undefined
  const pose = samplePose("Idle", 0)
  const fields = Object.keys(pose) as (keyof Pose)[]

  function request() {
    if (!dead && !lost && onScreen && !document.hidden && !frame) frame = requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = 0
    if (dead || lost || !onScreen || document.hidden) return
    const delta = previous ? Math.min(0.05, (now - previous) / 1000) : 0
    previous = now
    const animate = !options.paused && player.visible && document.hasFocus()
    if (animate) {
      clock += delta
      if (options.spin && !dragging) target += delta * 0.72
      const sample = samplePose(options.motion, clock)
      for (const k of fields) pose[k] += (sample[k] - pose[k]) * (1 - Math.exp(-delta * 26))
    }
    const turning = Math.abs(target - yaw) > 0.002
    if (!turning || dragging || options.reduced || options.paused) yaw = target
    else yaw += (target - yaw) * (1 - Math.exp(-delta * 10))
    posePlayer(player, pose, yaw)
    look.pose(clock,pose)
    if (pet?.root.visible) pet.pose(options.reduced ? 0 : clock)
    if (player.cape.visible) waveCape(clock, pose.cape)
    if (glow.visible) glow.material.opacity = moonOpacity(clock, options.reduced)
    logo.pose(clock)
    arcs.rotation.y = -clock * 0.32
    dust.rotation.y = clock * 0.036
    dust.position.y = 1.9 * Math.sin(clock * 0.56)
    shadow.visible = player.visible
    shadow.position.x = player.position.x
    shadow.material.uniforms.strength!.value = 0.95 - 0.21 * pose.y
    renderer.render(scene, camera)
    if (animate || turning && yaw !== target) request()
    else previous = 0
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect / 0.72)
    camera.updateProjectionMatrix()
    logo.fit(camera, h)
    renderer.setSize(w, h, false)
    request()
  }

  const raised: THREE.Mesh[] = []
  function updateLayers() {
    look.reset()
    for (const mesh of raised.splice(0)) { mesh.removeFromParent(); mesh.geometry.dispose() }
    player.skin.setOuterLayerVisible(true)
    look.mount(gear)
    const texture = player.skin.map?.image
    if (!options.layers || !(texture instanceof HTMLCanvasElement)) return
    const pixels = texture.getContext("2d")?.getImageData(0, 0, 64, 64).data
    if (!pixels) return
    const { head, body, rightArm, leftArm, rightLeg, leftLeg } = player.skin
    for (const part of [head, body, rightArm, leftArm, rightLeg, leftLeg]) {
      const original = part.outerLayer
      if (!(original instanceof THREE.Mesh) || !original.parent) continue
      const mesh = new THREE.Mesh(raisedLayer(original, pixels), original.material)
      mesh.position.copy(original.position)
      mesh.quaternion.copy(original.quaternion)
      original.parent.add(mesh)
      raised.push(mesh)
      original.visible = false
    }
  }

  function mount(clothes: ModelClothes | null) {
    gear=(clothes?.gear??[]).filter(retainedItem)
    look.mount(gear)
    const model = clothes?.petModel ?? undefined
    if (pet && model !== petModel) {
      pet.root.removeFromParent()
      pet.root.traverse(node => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose()
          for (const material of [node.material].flat()) material.dispose()
        }
      })
      pet = undefined
    }
    petModel = model
    if (clothes?.cat && !pet) pet = fireflyCat(player.skin.head, model)
    if (pet) pet.root.visible = !!clothes?.cat
    camera.position.set(0, clothes?.cat ? 13 : 11, clothes?.cat ? 96 : 84)
    camera.lookAt(0, clothes?.cat ? 1.35 : -1.65, 0)
    logo.mesh.material.color.setHex(gear.length>0?0x492c47:0xbb8da5)
    resize()
    request()
    const skin = clothes?.image ?? "", cape = gear.some(i=>closet[i]?.slot==="back") ? "" : clothes?.cape ?? ""
    const key = (clothes?.variant ?? "") + skin
    if (key !== skinKey) {
      skinKey = key
      const ticket = ++skinVersion
      player.visible = false
      player.skin.map?.dispose()
      player.skin.map = null
      request()
      if (skin) void readTexture(skin, false).then(texture => {
        if (dead || ticket !== skinVersion) { texture.dispose(); return }
        player.skin.map = texture
        player.skin.modelType = clothes?.variant === "slim" ? "slim" : "default"
        updateLayers()
        player.visible = true
        resize()
      }).catch(() => {
        if (!dead && ticket === skinVersion) problem("The skin could not be displayed. Try refreshing the profile.")
      })
    }
    const light = cape ? clothes?.capeGlow ?? "" : ""
    if (cape !== capeKey || light !== glowKey) {
      capeKey = cape
      glowKey = light
      glow.visible = false
      glow.material.map?.dispose()
      glow.material.map = null
      const ticket = ++capeVersion
      player.backEquipment = null
      player.cape.map?.dispose()
      player.cape.map = null
      request()
      if (light) void readTexture(light, true).then(texture => {
        if (dead || ticket !== capeVersion) { texture.dispose(); return }
        glow.material.map = texture
        glow.material.needsUpdate = true
        glow.visible = true
        request()
      }).catch(() => {
        if (!dead && ticket === capeVersion) problem("The cape glow could not be displayed.")
      })
      if (cape) void readTexture(cape, true).then(texture => {
        if (dead || ticket !== capeVersion) { texture.dispose(); return }
        player.cape.map = texture
        player.backEquipment = "cape"
        request()
      }).catch(() => {
        if (!dead && ticket === capeVersion) problem("The cape could not be displayed.")
      })
    }
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || dragging) return
    canvas.setPointerCapture(event.pointerId)
    dragging = { id: event.pointerId, x: event.clientX }
    target = yaw
  }
  function move(event: PointerEvent) {
    if (dragging?.id !== event.pointerId) return
    target += (event.clientX - dragging.x) * 0.016
    dragging.x = event.clientX
    request()
  }
  function up(event: PointerEvent) {
    if (dragging?.id === event.pointerId) dragging = undefined
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === "Home") target = frontAngle
    else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      target += (event.key === "ArrowRight" ? 1 : -1) * Math.PI / 8
    } else return
    event.preventDefault()
    request()
  }
  function visibility() { previous = 0; request() }
  function contextLost(event: Event) { event.preventDefault(); lost = true }
  function restored() { lost = false; resize() }
  const listeners = new AbortController()
  const signal = listeners.signal
  canvas.addEventListener("pointerdown", down, { signal })
  canvas.addEventListener("pointermove", move, { signal })
  canvas.addEventListener("lostpointercapture", up, { signal })
  canvas.addEventListener("keydown", keydown, { signal })
  canvas.addEventListener("webglcontextlost", contextLost, { signal })
  canvas.addEventListener("webglcontextrestored", restored, { signal })
  document.addEventListener("visibilitychange", visibility, { signal })
  window.addEventListener("focus", visibility, { signal })
  const visible = new IntersectionObserver(entries => { onScreen = entries.some(e => e.isIntersecting); visibility() })
  const size = new ResizeObserver(resize)
  visible.observe(canvas)
  size.observe(canvas)
  resize()
  return {
    mount,
    set(next: StageOptions) {
      if (next.paused && (options.motion !== next.motion || next.reduced && !options.reduced)) {
        Object.assign(pose, samplePose(next.motion, 0))
      }
      const changed = next.layers !== options.layers
      options = next
      if (changed) updateLayers()
      else look.mount(gear)
      request()
    },
    face(back: boolean) {
      const angle = back ? Math.PI + 0.19 : frontAngle
      target = yaw + Math.atan2(Math.sin(angle - yaw), Math.cos(angle - yaw))
      request()
    },
    dispose() {
      dead = true
      look.reset()
      cancelAnimationFrame(frame)
      listeners.abort()
      size.disconnect()
      visible.disconnect()
      player.skin.map?.dispose()
      player.cape.map?.dispose()
      glow.material.map?.dispose()
      const materials = new Set<THREE.Material>()
      const geometry = new Set<THREE.BufferGeometry>()
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          geometry.add(obj.geometry)
          for (const m of [obj.material].flat()) materials.add(m)
        }
      })
      materials.forEach(m => m.dispose())
      geometry.forEach(g => g.dispose())
      renderer.dispose()
    },
  }
}
