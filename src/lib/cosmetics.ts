import { crests, marker, plumes } from "./forms"
import { loadSkinToCanvas } from "skinview-utils"

export type Design = {
  hat: "headset" | "visor" | "crown" | ""
  collar: "scarf" | "pendant" | ""
  shoes: boolean
  crest: typeof crests[number]
  wings: typeof plumes[number]
  colour: string
}
export const clean: Design = { hat: "", collar: "", shoes: false, crest: "", wings: "", colour: "#ff4285" }

export const wingArt = {
  dusk: [
    "                 23W",
    "               23WW2",
    "            223WW321",
    "          23WWW3211 ",
    "        23WW3321123 ",
    "      233332112233  ",
    "     232221223332   ",
    "   223211233321  2  ",
    "  231112332112233   ",
    " 231123322233321    ",
    "2312322333211   2   ",
    "2111222111122332    ",
    "11 211  233321      ",
    "   2   2311 23      ",
    "      22  23        ",
    "         2          ",
  ],
  frost: [
    "                W   ",
    "            W  W32  ",
    "          W 3  321  ",
    "        W 3 32 32   ",
    "        323 32 21 W ",
    "      W 323 21 1 32 ",
    "     W3 321 21  32  ",
    "    W32 21 11  32  W",
    "  W 32  21  1232 W3 ",
    " W3 21  1 12321 32  ",
    "322 1  123321  21   ",
    "32 12333211 1232 W  ",
    "21222111 123321 32  ",
    "21    123321  32    ",
    "    22211  232      ",
    "        222         ",
  ],
} as const
const crestArt = {
  ears: [
    "                ",
    "                ",
    "                ",
    "  11        11  ",
    "  121      121  ",
    "  1321    1231  ",
    "  13W211112W31  ",
    "  122111111221  ",
  ],
  halo: [
    "                ",
    "                ",
    "      WWWW      ",
    "   W33    33W   ",
    "  3          3  ",
    "   233    332   ",
    "      2222      ",
    "                ",
  ],
}

function shade(colour: string, to: number, amount: number) {
  const rgb = parseInt(colour.slice(1), 16)
  return "#" + [16, 8, 0].map(shift =>
    Math.round(((rgb >> shift) & 255) * (1 - amount) + to * amount).toString(16).padStart(2,"0")).join("")
}

export function palette(colour: string): Record<string, string> {
  return { "1": shade(colour, 8, .53), "2": colour, "3": shade(colour, 255, .51), W: "#fff6ff" }
}

// Ears v0 feature pixels and Alfalfa v1. The carrier uses only the regions
// Minecraft makes opaque. The outer clothing and front of the face stay clear.
const regions = [
  [8,0,24,8], [0,8,8,16], [16,8,32,16], [4,16,12,20], [20,16,36,20],
  [44,16,52,20], [0,20,56,32], [20,48,28,52], [36,48,44,52], [16,52,48,64],
] as const
const alpha = regions.flatMap(([x,y,r,b]) =>
  Array.from({length: r-x}, (_, i) => Array.from({length: b-y}, (_, j) => ((y+j)*64 + x+i)*4 + 3)).flat())
const signature = [0xea,0x1f,0xa1,0xfa,1,1]

export function storeWing(pixels: Uint8ClampedArray, png: Uint8Array) {
  const bytes = [...signature]
  for (let i=0; i<=png.length; i+=255) {
    const part = png.slice(i, i+255)
    bytes.push(part.length, ...part)
  }
  bytes.push(0)
  if (bytes.length*8 > alpha.length*7) throw Error("The wing texture is too large for this skin.")
  let value = 0n
  for (const n of bytes) value = (value << 8n) | BigInt(n)
  for (const index of alpha) {
    pixels[index] = 255 - Number(value & 127n)
    value >>= 7n
  }
}

export function extractWing(pixels: Uint8ClampedArray) {
  let value = 0n
  for (let k=alpha.length-1; k>=0; k--) {
    const a = pixels[alpha[k]!]!
    if (a < 128) return
    value = (value << 7n) | BigInt(255 - a)
  }
  const bytes: number[] = []
  while (value) { bytes.push(Number(value & 255n)); value >>= 8n }
  bytes.reverse()
  if (!signature.every((byte,i) => bytes[i] === byte)) return
  let offset = signature.length
  const result: number[] = []
  while (offset < bytes.length) {
    const length = bytes[offset++]!
    if (offset + length >= bytes.length) return
    result.push(...bytes.slice(offset, offset + length))
    offset += length
    if (length < 255) return new Uint8Array(result)
  }
  return undefined
}

function paint(ctx: CanvasRenderingContext2D, x: number, y: number, art: readonly string[], colour: string) {
  const colours = palette(colour)
  art.forEach((row,j) => [...row].forEach((cell,i) => {
    if (colours[cell]) {
      ctx.fillStyle = colours[cell]
      ctx.fillRect(x+i,y+j,1,1)
    }
  }))
}

function layers(ctx: CanvasRenderingContext2D, look: Design) {
  const ink = "#211a31", white = "#fff4f9", tint = look.colour, dark = shade(tint, 8, .49)
  function rect(x: number, y: number, w: number, h: number, c: string) {
    ctx.fillStyle=c
    ctx.fillRect(x,y,w,h)
  }
  if (look.hat === "headset") {
    rect(40,3,8,3,ink)
    rect(40,4,8,1,tint)
    for (const x of [34,50]) {
      rect(x+1,8,2,6,ink); rect(x,11,4,4,ink); rect(x,12,4,2,tint)
      rect(x+1,11,2,4,tint); rect(x+1,12,2,2,white)
    }
    for (const x of [39,48]) rect(x,11,1,4,tint)
  } else if (look.hat === "visor") {
    rect(33,12,22,1,ink)
    paint(ctx,40,11,["11111111","W323W323","23232323","111  111"],tint)
  } else if (look.hat === "crown") {
    rect(32,10,32,1,dark); rect(32,9,32,1,tint)
    for (let x=32; x<64; x+=4) rect(x,8,1,1,white)
    paint(ctx,40,8,["3  33  3","232WW232","12233221"],tint)
  }
  if (look.collar === "scarf") {
    rect(16,36,24,2,tint); rect(16,38,24,1,dark)
    rect(20,32,8,4,tint); rect(21,37,2,6,tint); rect(21,41,2,1,white)
    rect(21,43,2,1,dark); rect(24,37,3,1,shade(tint,255,.4))
  } else if (look.collar === "pendant") {
    paint(ctx,20,36,["W      W"," W    W ","  W  W  ","   33   ","  3W23  ","   22   "],tint)
  }
  if (look.shoes) {
    for (const [x,y] of [[0,44],[0,60]] as const) {
      rect(x,y,16,4,dark); rect(x,y+1,16,2,tint); rect(x,y+3,16,1,white)
      rect(x+5,y,2,2,white); rect(x+4,y+2,4,1,ink)
    }
    rect(8,32,4,4,white); rect(8,48,4,4,white)
  }
}

function extension(ctx: CanvasRenderingContext2D, look: Design) {
  const blue = "#3f23d8", red = "#d82350"
  // The unused corner outside the hat UV islands identifies original Morn meshes.
  const base = crests.indexOf(look.crest) * 256 + plumes.indexOf(look.wings)
  ;[marker, 0x010000 + base, parseInt(look.colour.slice(1),16)].forEach((rgb, i) => {
    ctx.fillStyle = "#" + rgb.toString(16).padStart(6,"0")
    ctx.fillRect(60+i,0,1,1)
  })
  const flags = [blue, look.crest && look.crest !== "horns" ? blue : red, blue, red, red, blue, blue, blue,
    look.wings ? "#d823b7" : red, blue, blue, blue, blue, blue, blue, blue]
  flags.forEach((colour, n) => {
    ctx.fillStyle = colour
    ctx.fillRect(n%4,32+Math.floor(n/4),1,1)
  })
  if (look.crest && look.crest !== "horns") {
    ctx.clearRect(24,0,16,8)
    paint(ctx,24,0,crestArt[look.crest],look.colour)
    ctx.save()
    ctx.translate(56,44)
    ctx.rotate(-Math.PI/2)
    ctx.clearRect(0,0,16,8)
    paint(ctx,0,0,crestArt[look.crest],look.colour)
    ctx.restore()
  }
  if (look.wings) {
    const wing = document.createElement("canvas")
    wing.width=20; wing.height=16
    paint(wing.getContext("2d")!,0,0,wingArt[look.wings],look.colour)
    const png = Uint8Array.from(atob(wing.toDataURL().split(",")[1]!), c => c.charCodeAt(0))
    const image = ctx.getImageData(0,0,64,64)
    storeWing(image.data,png)
    ctx.putImageData(image,0,0)
  }
}

export async function dress(original: string, look: Design) {
  if (!original.startsWith("data:image/png;base64,")) throw Error("Select a valid Minecraft skin.")
  const source = new Image()
  source.src = original
  await source.decode()
  if (source.width !== 64 || ![32,64].includes(source.height)) throw Error("Unsupported skin dimensions.")
  const canvas = document.createElement("canvas")
  loadSkinToCanvas(canvas,source)
  const ctx = canvas.getContext("2d")!
  layers(ctx,look)
  if (look.wings || look.crest) extension(ctx,look)
  return canvas.toDataURL("image/png")
}

export function accessories(ctx: CanvasRenderingContext2D) {
  const rgba = ctx.getImageData(0,0,64,64).data
  const magic = (x: number, y: number) => {
    const i = 4*(x+y*64)
    return (rgba[i]!<<16) + (rgba[i+1]!<<8) + rgba[i+2]!
  }
  if (magic(0,32) !== 0x3f23d8) return {}
  const crest = magic(1,32) === 0x3f23d8 && magic(2,32) === 0x3f23d8
  const png = magic(0,34) === 0xd823b7 ? extractWing(rgba) : undefined
  const valid = png && png.length > 24 && new DataView(png.buffer).getUint32(16) === 20 &&
    new DataView(png.buffer).getUint32(20) === 16
  return { crest, wing: valid ? "data:image/png;base64," + btoa(String.fromCharCode(...png)) : "" }
}
