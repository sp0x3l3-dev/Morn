import { Mesh, MeshBasicMaterial, Vector3 } from "three"
import { swimmingGoldfish } from "./goldfishMotion"
import { describe, expect, it } from "vitest"
import { closet } from "./locker"
import { licensedItems, licensedGeometry } from "./licensedModels"
describe("licensed cosmetics",()=>{
  it("keeps existing catalogue identifiers and finite authored triangles",()=>{
    expect(closet).toHaveLength(102)
    expect(closet[36]?.name).toBe("Goldfish")
    expect(closet.slice(90).every(item=>item.group==="Halos"&&item.slot==="halo")).toBe(true)
    expect(Object.keys(licensedItems)).toEqual(["36"])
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

it("swims nose first, flexes the tail and loops without drifting",()=>{
  const fish=licensedItems[36]!
  expect(fish.motion).toBe("swim")
  const geo=licensedGeometry(fish)
  const mesh=new Mesh(geo,new MeshBasicMaterial())
  const pose=swimmingGoldfish(mesh)
  const p=geo.getAttribute("position")
  let nose=0,tail=0
  for(let i=1;i<p.count;i++){
    if(p.getZ(i)>p.getZ(nose))nose=i
    if(p.getZ(i)<p.getZ(tail))tail=i
  }
  const head=p.getX(nose)
  pose(0)
  const start=mesh.position.clone(),first=Array.from(p.array)
  const beats:number[]=[]
  let nearest=-Infinity
  const point=new Vector3()
  for(let i=1;i<=150;i++){
    const forward=new Vector3(0,0,1).applyQuaternion(mesh.quaternion)
    const prev=mesh.position.clone()
    pose(i/30)
    expect(mesh.position.clone().sub(prev).normalize().dot(forward)).toBeGreaterThan(.98)
    expect(p.getX(nose)).toBe(head)
    beats.push(p.getX(tail))
    mesh.updateMatrix()
    for(let j=0;j<p.count;j++){
      point.set(p.getX(j),p.getY(j),p.getZ(j)).applyMatrix4(mesh.matrix)
      nearest=Math.max(nearest,fish.center[0]!+point.x)
    }
  }
  expect(nearest).toBeLessThan(-9)
  expect(Math.max(...beats)-Math.min(...beats)).toBeGreaterThan(1.95)
  expect(mesh.position.equals(start)).toBe(true)
  expect(Array.from(p.array)).toEqual(first)
  expect(geo.getAttribute("normal").array.every(Number.isFinite)).toBe(true)
  geo.dispose()
  mesh.material.dispose()
})
