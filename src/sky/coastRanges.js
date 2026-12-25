import * as THREE from 'three'
import { staticRanges } from '../staticRanges.js'

// Sort the coastline once. Inland and reflected views have different
// projections, so trim the same index buffer for each actual camera.
export function trimCoast(mesh) {
  const g = mesh.geometry
  const p = g.attributes.position, ids = g.index.array
  const triangles = new Array(ids.length / 3)
  for (let i = 0; i < ids.length; i += 3) {
    triangles[i / 3] = { i, x: p.getX(ids[i]) + p.getX(ids[i+1]) + p.getX(ids[i+2]) }
  }
  triangles.sort((a,b) => a.x - b.x)
  const original = ids.slice()
  for (let j = 0; j < triangles.length; j++) {
    const i = triangles[j].i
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
