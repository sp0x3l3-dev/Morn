import { expect, it } from "vitest"
import * as THREE from "three"
import { createStageLogo } from "./stageLogo"

it("keeps the entire block logo in one draw with a separate cube above its right shoulder", () => {
  const { mesh } = createStageLogo()
  const vertices = mesh.geometry.getAttribute("position")
  expect(vertices.count / 3).toBeLessThan(200)
  expect(mesh.geometry.groups).toHaveLength(0)
  expect(mesh.geometry.getAttribute("color").count).toBe(vertices.count)
  const cube = new THREE.Box3()
  const body = new THREE.Box3()
  for (let i = 0; i < vertices.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(vertices, i)
    if (p.x > 6 && p.y > 7) cube.expandByPoint(p)
    else body.expandByPoint(p)
  }
  expect(cube.getSize(new THREE.Vector3()).toArray()).toEqual([4.5, 4.5, 4.5])
  expect(cube.getCenter(new THREE.Vector3()).x).toBe(9)
  expect(body.min.x).toBeCloseTo(-body.max.x)
  expect(body.min.x).toBeCloseTo(-14.7)
  expect(body.max.z).toBeCloseTo(1.8)
  mesh.material.dispose()
  mesh.geometry.dispose()
})

it.each([[320,320], [360,500], [395,650], [620,320], [700,500], [801,600], [1200,680]])(
  "clears the controls, stage edges and player at %i by %i", (w, h) => {
    const camera = new THREE.PerspectiveCamera(31, w / h, 0.5, 220)
    camera.position.set(0, 11, 84)
    camera.lookAt(0, -1.65, 0)
    camera.zoom = Math.min(1, camera.aspect / 0.72)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const logo = createStageLogo()
    logo.fit(camera, h)
    const mesh = logo.mesh
    const vertices = mesh.geometry.getAttribute("position")
    const point = new THREE.Vector3()
    const bounds = new THREE.Box3()
    let nearest = -Infinity
    for (let seconds = 0; seconds < 60; seconds += 0.4) {
      logo.pose(seconds)
      mesh.updateMatrixWorld()
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld)
        nearest = Math.max(nearest, point.z)
        bounds.expandByPoint(point.project(camera))
      }
    }
    expect(nearest).toBeLessThan(-9)
    expect((1 - bounds.max.y) * h / 2).toBeGreaterThan(55)
    expect(bounds.min.y).toBeGreaterThan(-0.95)
    expect(bounds.min.x).toBeGreaterThan(-0.95)
    expect(bounds.max.x).toBeLessThan(0.95)
    mesh.material.dispose()
    mesh.geometry.dispose()
  },
)
