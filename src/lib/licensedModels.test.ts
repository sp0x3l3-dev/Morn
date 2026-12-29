import { describe, expect, it } from "vitest"
import { closet } from "./locker"
import { licensedItems, licensedGeometry } from "./licensedModels"
describe("licensed cosmetics",()=>{
  it("keeps existing catalogue identifiers and finite authored triangles",()=>{
    expect(closet).toHaveLength(90)
    expect(Object.keys(licensedItems)).toHaveLength(34)
    for(const [id,item] of Object.entries(licensedItems)){
      expect(closet[Number(id)]).toBeDefined()
      expect(item.thumb.startsWith("iVBORw0KGgo")).toBe(true)
      const geo=licensedGeometry(item)
      const position=geo.getAttribute("position"), normal=geo.getAttribute("normal"), color=geo.getAttribute("color")
      expect(position.count%3).toBe(0)
      expect(position.count).toBeGreaterThan(100)
      expect(normal.count).toBe(position.count)
      expect(color.count).toBe(position.count)
      expect(position.array.every(Number.isFinite)).toBe(true)
      expect(normal.array.every(Number.isFinite)).toBe(true)
      expect(color.array.every(Number.isFinite)).toBe(true)
      expect(geo.boundingSphere!.radius).toBeGreaterThan(0)
      geo.dispose()
    }
  })
})
