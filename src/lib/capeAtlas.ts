// One 10 × 16 print covers each face of skinview3d's 64 × 32 atlas.
// Continue the outermost pixels around the seams at the source resolution.
export function paintCapeAtlas(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const { width: w, height: h } = image
  const unit = w / 10
  canvas.width = 64 * unit
  canvas.height = 32 * unit
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, unit, unit)
  ctx.drawImage(image, 12 * unit, unit)
  ctx.drawImage(image, 0, 0, 1, h, 0, unit, unit, h)
  ctx.drawImage(image, w - 1, 0, 1, h, 11 * unit, unit, unit, h)
  ctx.drawImage(image, 0, 0, w, 1, unit, 0, w, unit)
  ctx.drawImage(image, 0, h - 1, w, 1, 11 * unit, 0, w, unit)
}
