// An 80 × 128 print covers one face of skinview3d's 64 × 32 atlas at 8× scale.
// Continue the outermost pixels around the four seams, including the hem.
// This also preserves transparent pixels when drawing the glow mask.
export function paintCapeAtlas(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 8, 8)
  ctx.drawImage(image, 96, 8)
  ctx.drawImage(image, 0, 0, 1, 128, 0, 8, 8, 128)
  ctx.drawImage(image, 79, 0, 1, 128, 88, 8, 8, 128)
  ctx.drawImage(image, 0, 0, 80, 1, 8, 0, 80, 8)
  ctx.drawImage(image, 0, 127, 80, 1, 88, 0, 80, 8)
}
