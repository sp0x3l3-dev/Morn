import * as T from "three"

// Same body-local path as GoldfishMotion.java. Three's forward axis is +Z.
export function swimPose(seconds: number) {
  const phase = (seconds % 5) * (2 * Math.PI / 5)
  const a = phase + .84
  const u = Math.sin(a), v = Math.cos(a)
  return {
    x: -3.4 + 1.76*v, y: 1.35 + .91*Math.sin(2*a + .26), z: 3.6*u,
    yaw: -Math.atan2(1.76*u, 3.6*v),
    pitch: -Math.atan2(1.82*Math.cos(2*a + .26), Math.hypot(1.76*u, 3.6*v)),
    bend: Math.sin(9*phase), lag: Math.sin(9*phase - 1.45),
  }
}

export function swimmingGoldfish(mesh: T.Mesh) {
  const center = mesh.position.clone()
  const p = mesh.geometry.getAttribute("position"), n = mesh.geometry.getAttribute("normal")
  const rest = p.clone(), normals = n.clone()
  const weights = Float32Array.from({length: p.count}, (_, i) => Math.max(0, (1.2-rest.getZ(i))/4.5))
  // Allow for the moving tail when culling the mesh.
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.boundingSphere!.radius += 1
  return (seconds: number) => {
    const {x,y,z,yaw,pitch,bend,lag} = swimPose(seconds)
    mesh.position.set(center.x+x, center.y+y, center.z+z)
    mesh.rotation.set(pitch, yaw, 0, "YXZ")
    for (let i=0; i<p.count; i++) {
      const w = weights[i]!
      if (!w) continue
      p.setX(i, rest.getX(i) + w*w*(bend + w*(lag-bend)))
      // Inverse transpose of the local tail shear, with Z reflected.
      const slope = w*(2*bend + 3*w*(lag-bend))/4.5
      const nx=normals.getX(i), ny=normals.getY(i), nz=normals.getZ(i)+slope*nx
      const length = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1
      n.setXYZ(i, nx/length, ny/length, nz/length)
    }
    p.needsUpdate = n.needsUpdate = true
  }
}
