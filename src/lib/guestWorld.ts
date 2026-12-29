// Morn Wilds is a self-contained original voxel sandbox. No Minecraft data or services.
export const WIDTH = 48
export const HEIGHT = 32
export const DEPTH = 48
export const VOLUME = WIDTH * HEIGHT * DEPTH
export const MAX_WORLDS = 16
export const GUEST_STORAGE = "morn-wilds-worlds-v1"
export const materials = [
  { name: "Jade moss", color: 0x72b9a0, glow: 0 },
  { name: "Ochre", color: 0xc68e69, glow: 0 },
  { name: "Slate", color: 0x596580, glow: 0 },
  { name: "Amber", color: 0xf6b65d, glow: 0x6d350a },
  { name: "Amethyst", color: 0xb181de, glow: 0x201033 },
  { name: "Moonstone", color: 0xcad8df, glow: 0 },
  { name: "Verdigris", color: 0x458f92, glow: 0 },
  { name: "Starlight", color: 0x6ce9e2, glow: 0x158e85 },
] as const
export type Point = [number, number, number]
export type World = {
  id: string
  name: string
  seed: number
  created: number
  updated: number
  blocks: Uint8Array
  position: Point
  yaw: number
  pitch: number
}
export type WorldData = Omit<World, "blocks"> & { blocks: string; format: 1 }

export function inside(x: number, y: number, z: number) {
  return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && z >= 0 && z < DEPTH &&
    Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z)
}
export function index(x: number, y: number, z: number) {
  return (y * DEPTH + z) * WIDTH + x
}
export function block(w: World, x: number, y: number, z: number): number {
  return inside(x,y,z) ? w.blocks[index(x,y,z)]! : 0
}
export function setBlock(w: World, x: number, y: number, z: number, material: number) {
  if (!inside(x,y,z) || y === 0 || !Number.isInteger(material) || material < 0 || material > materials.length) return false
  const i = index(x,y,z)
  if (w.blocks[i] === material) return false
  w.blocks[i] = material
  return true
}
function hash(x: number, z: number, seed: number) {
  let n = Math.imul(x + 12345, 374761393) ^ Math.imul(z + 67890, 668265263) ^ seed
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
function smooth(x: number) { return x * x * (3 - 2 * x) }
function noise(x: number, z: number, seed: number) {
  const ix = Math.floor(x), iz = Math.floor(z), a = smooth(x - ix), b = smooth(z - iz)
  const u = hash(ix, iz, seed) * (1-a) + hash(ix+1, iz, seed)*a
  const v = hash(ix, iz+1, seed) * (1-a) + hash(ix+1, iz+1, seed)*a
  return u*(1-b)+v*b
}
export function surface(w: World, x: number, z: number) {
  for (let y = HEIGHT - 1; y >= 0; y--) if (block(w,x,y,z)) return y + 1
  return 1
}
export function spawn(w: World): Point {
  const x = WIDTH / 2, z = DEPTH / 2
  return [x + .5, surface(w,x,z) + .02, z + .5]
}
export function createWorld(name: string, seed: number, id: string = globalThis.crypto.randomUUID()): World {
  seed = seed >>> 0
  const now = Date.now()
  const w: World = { id, name: name.trim().slice(0,60) || "New wilds", seed, created: now, updated: now,
    blocks: new Uint8Array(VOLUME), position: [0,0,0], yaw: .7, pitch: -.12 }
  for (let z=0; z<DEPTH; z++) for (let x=0; x<WIDTH; x++) {
    const basin = Math.sin(x/8) * Math.cos(z/11)
    const h = Math.floor(5 + noise(x/13,z/13,seed)*9 + noise(x/5,z/5,seed+194)*4 + basin*2)
    const biome = noise(x/11 + 51,z/11,seed+37)
    const top = biome > .64 ? 5 : biome < .32 ? 2 : 1
    for (let y=0; y<h; y++) {
      w.blocks[index(x,y,z)] = y === h-1 ? top : y >= h-3 ? 2 : 3
      if (y > 1 && y < h-3 && hash(x+y*13,z-y*7,seed) > .965) w.blocks[index(x,y,z)] = 4
    }
    // Original jewel-like mineral spires on the surface.
    const crystal = hash(x,z,seed+4431)
    if (x>1 && x<WIDTH-2 && z>1 && z<DEPTH-2 && Math.hypot(x-WIDTH/2,z-DEPTH/2)>4 && crystal > .982) {
      const n = 1 + Math.floor(hash(x,z,seed+7)*3)
      for (let y=h; y<h+n; y++) w.blocks[index(x,y,z)] = crystal > .994 ? 8 : 4
      if (n >= 2) w.blocks[index(x+1,h,z)] = 5
    }
  }
  w.position = spawn(w)
  return w
}
export function touches(w: World, p: Point) {
  const r = .29, h = 1.72, eps = .0001
  if (p[0]-r < 0 || p[0]+r >= WIDTH || p[2]-r < 0 || p[2]+r >= DEPTH || p[1] < 0 || p[1]+h > HEIGHT+8) return true
  for (let y=Math.floor(p[1]+eps);y<=Math.floor(p[1]+h-eps);y++)
    for (let z=Math.floor(p[2]-r+eps);z<=Math.floor(p[2]+r-eps);z++)
      for (let x=Math.floor(p[0]-r+eps);x<=Math.floor(p[0]+r-eps);x++)
        if (block(w,x,y,z)) return true
  return false
}
export function moveAxis(w: World, p: Point, axis: 0|1|2, delta: number) {
  if (!Number.isFinite(delta)) return false
  const steps = Math.max(1, Math.ceil(Math.abs(delta)/.18)), step = delta / steps
  for(let n=0;n<steps;n++) {
    p[axis] += step
    if (touches(w,p)) { p[axis] -= step; return false }
  }
  return true
}
export type Hit = { cell: Point; previous: Point | null; material: number }
// Grid ray traversal, independent of rendering, including exact adjacent placement cell.
export function target(w: World, origin: Point, direction: Point, range = 7): Hit | null {
  const p: Point = origin.map(Math.floor) as Point
  const len = Math.hypot(...direction)
  if (len < 1e-8 || !Number.isFinite(len)) return null
  const d = direction.map(v=>v/len) as Point
  const step = d.map(v=>v<0?-1:1) as Point
  const delta = d.map(v=>v===0?Infinity:Math.abs(1/v)) as Point
  const next = d.map((v,i)=>v===0?Infinity:((p[i]!+(v>0?1:0))-origin[i]!)/v) as Point
  let distance = 0, previous: Point | null = null
  while(distance <= range) {
    const m = block(w,...p)
    if(m) return {cell:[...p],previous,material:m}
    previous = inside(...p) ? [...p] : null
    const axis = next[0]<=next[1] && next[0]<=next[2]?0:next[1]<=next[2]?1:2
    distance = next[axis]
    p[axis] += step[axis]
    next[axis] += delta[axis]
  }
  return null
}
export function place(w: World, player: Point, hit: Hit, material: number) {
  if (!hit.previous || block(w,...hit.previous) || !setBlock(w,...hit.previous,material)) return false
  if (touches(w, player)) { setBlock(w,...hit.previous,0); return false }
  return true
}
export function visible(w: World,x:number,y:number,z:number) {
  return [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
    .some(([a,b,c])=>!block(w,x+a!,y+b!,z+c!))
}
export function packWorld(w: World): WorldData {
  let bytes = ""
  for (let i=0;i<w.blocks.length;i+=8192) bytes+=String.fromCharCode(...w.blocks.subarray(i,i+8192))
  return {...w, blocks:btoa(bytes),format:1}
}
export function unpackWorld(value: unknown): World {
  if (!value || typeof value !== "object") throw Error("Invalid Wilds world.")
  const w = value as Partial<WorldData>
  const numeric = (n:unknown): n is number=>typeof n==="number" && Number.isFinite(n)
  if (w.format!==1 || typeof w.id!=="string" || !/^[a-zA-Z0-9-]{1,64}$/.test(w.id) ||
      typeof w.name!=="string" || !w.name.trim() || w.name.length>60 ||
      !numeric(w.seed) || !Number.isInteger(w.seed) || w.seed<0 || w.seed>0xffffffff ||
      !numeric(w.created) || !numeric(w.updated) || !numeric(w.yaw) || !numeric(w.pitch) ||
      !Array.isArray(w.position) || w.position.length!==3 || !w.position.every(numeric) ||
      typeof w.blocks!=="string" || w.blocks.length!==Math.ceil(VOLUME/3)*4) throw Error("Invalid Wilds world.")
  const bytes = Uint8Array.from(atob(w.blocks), s=>s.charCodeAt(0))
  if (bytes.length!==VOLUME || bytes.some(n=>n>materials.length)) throw Error("Invalid block data.")
  for(let z=0;z<DEPTH;z++)for(let x=0;x<WIDTH;x++)if(!bytes[index(x,0,z)])throw Error("Missing world foundation.")
  const world: World = { id:w.id,name:w.name,seed:w.seed,created:w.created,updated:w.updated,blocks:bytes,
    position:[...w.position],yaw:w.yaw,pitch:Math.max(-1.5,Math.min(1.5,w.pitch)) }
  if(touches(world,world.position)) world.position=spawn(world)
  return world
}
export function loadWorlds(storage: Pick<Storage,"getItem">) {
  const raw=storage.getItem(GUEST_STORAGE)
  if(!raw) return [] as World[]
  const value:unknown=JSON.parse(raw)
  if(!Array.isArray(value)||value.length>MAX_WORLDS)throw Error("Invalid saved Wilds library.")
  const worlds=value.map(unpackWorld)
  if(new Set(worlds.map(w=>w.id)).size!==worlds.length)throw Error("Duplicate world IDs.")
  return worlds
}
export function saveWorlds(storage: Pick<Storage,"setItem">, worlds: World[]) {
  if(worlds.length>MAX_WORLDS)throw Error("World library is full. Export and remove a world first.")
  storage.setItem(GUEST_STORAGE,JSON.stringify(worlds.map(packWorld)))
}
