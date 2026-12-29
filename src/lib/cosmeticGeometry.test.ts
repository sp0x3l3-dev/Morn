import { describe, expect, it } from "vitest"
import { closet } from "./locker"
import { sculptGeometry, sculptKind } from "./cosmeticGeometry"

describe("sculpted cosmetics",()=>{
  it("builds finite smooth-normal geometry for all 90 cosmetics",()=>{
    const kinds=new Set<string>()
    for(const item of closet)for(const box of item.boxes){
      const [, , ,w,h,d,rgb,,print]=box
      const kind=sculptKind(item,w!,h!,d!,print!)
      kinds.add(kind)
      const mesh=sculptGeometry(kind,w!,h!,d!,rgb!)
      const pos=mesh.getAttribute("position"),normal=mesh.getAttribute("normal")
      expect(pos.count).toBeGreaterThan(24)
      expect(normal.count).toBe(pos.count)
      expect(pos.array.every(Number.isFinite)).toBe(true)
      expect(normal.array.every(Number.isFinite)).toBe(true)
      mesh.dispose()
    }
    expect(kinds).toEqual(new Set(["gem","panel","rounded","ring","organic","feather"]))
  })
})
