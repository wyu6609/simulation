import * as THREE from 'three'
import { staticRanges } from '../staticRanges.js'

// Sort once along the coast (X) or by elevation on a nearby tower (Y).
// Inland and reflected views have different
// projections, so trim the same index buffer for each actual camera.
export function trimCoast(mesh, axis = 0) {
  const g = mesh.geometry
  const p = g.attributes.position, ids = g.index.array
  const at = i => p.getComponent(ids[i], axis)
  // Keep sort keys and triangle IDs in contiguous buffers. Allocating a
  // temporary object per face produced a burst of garbage on room entry.
  const triangles = new Uint32Array(ids.length / 3)
  const keys = new Float64Array(triangles.length)
  for (let j = 0; j < triangles.length; j++) {
    const i = j * 3
    triangles[j] = j
    keys[j] = at(i) + at(i+1) + at(i+2)
  }
  triangles.sort((a,b) => keys[a] - keys[b])
  const original = ids.slice()
  for (let j = 0; j < triangles.length; j++) {
    const i = triangles[j] * 3
    ids[j*3] = original[i]
    ids[j*3+1] = original[i+1]
    ids[j*3+2] = original[i+2]
  }
  const trim = staticRanges(g)
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  const intersects = box => frustum.intersectsBox(box)
  mesh.onBeforeRender = (renderer, scene, camera) => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    frustum.setFromProjectionMatrix(matrix)
    if (!trim(intersects)) g.setDrawRange(0, 0)
  }
}
