import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"

// Outline of the 3.6-unit stroke in Logo.tsx, clipped to flat caps and shoulders.
// Keeping the diagonals continuous gives the letter one solid silhouette.
const outline = [
  [1.4, 27.3], [1.4, 10], [4.01, 10], [9.41, 16.08], [15.05, 7.8],
  [16.95, 7.8], [22.59, 16.08], [27.99, 10], [30.6, 10], [30.6, 27.3],
  [27, 27.3], [27, 16.53], [23.21, 20.8], [21.45, 20.8], [16, 12.8],
  [10.55, 20.8], [8.79, 20.8], [5, 16.53], [5, 27.3],
] as const

// Bake the face tones once. Moving stage lights stay focused on the player.
function shade(g: THREE.BufferGeometry, cube = false) {
  const pos = g.getAttribute("position"), normal = g.getAttribute("normal")
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const foot = new THREE.Color(cube ? 0xff558e : 0x911245)
  const peak = new THREE.Color(cube ? 0xff93bb : 0xf52d75)
  const top = new THREE.Color(cube ? 0xffc3d9 : 0xff7da7)
  const side = new THREE.Color(cube ? 0xc51c60 : 0x7a0d38)
  const bottom = new THREE.Color(0x520d30)
  const color = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const y = normal.getY(i), z = normal.getZ(i)
    const t = THREE.MathUtils.clamp(cube ? (pos.getY(i) - 7.5) / 4.5 : (pos.getY(i) + 11.3) / 19.5, 0, 1)
    if (z > 0.99) color.copy(foot).lerp(peak, t)
    else {
      color.copy(side).lerp(y > 0 ? top : bottom, Math.abs(y))
      if (z > 0) color.lerp(top, 0.35 + y * 0.22)
    }
    colors.setXYZ(i, color.r, color.g, color.b)
  }
  g.setAttribute("color", colors)
}

export function createStageLogo() {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x - 16, 16 - y)))
  shape.closePath()
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: 3.4, steps: 1, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1,
  }).translate(0, 0, -1.7)
  const dot = new THREE.BoxGeometry(4.5, 4.5, 4.5).toNonIndexed().translate(9, 9.75, 0)
  shade(body)
  shade(dot, true)
  const geometry = mergeGeometries([body, dot])
  body.dispose()
  dot.dispose()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }))
  mesh.name = "Morn"
  mesh.position.z = -26
  mesh.rotation.set(0.16, -0.31, 0, "YXZ")
  let rest = -2.8

  function pose(seconds: number) {
    mesh.rotation.y = -0.31 + 0.05 * Math.sin(seconds * 0.63)
    mesh.position.y = rest + 0.24 * Math.sin(seconds * 0.85)
  }
  function fit(camera: THREE.PerspectiveCamera, height: number) {
    mesh.scale.setScalar(Math.min(1.65, 1.73 * camera.aspect / camera.zoom))
    // Keep the cube clear of the Front / Back controls in short windows.
    rest = -2.8 - Math.max(0, 60 / height - 0.1) * 62
  }
  pose(0)
  return { mesh, fit, pose }
}
