import * as THREE from 'three'

// The distant districts wrap most of the horizon. Their bounding spheres
// reach the apartment even when a phone shows only the central towers.
// The outer districts start at the river-facing centre and extend outwards.
// Cull a suffix of whole lots, so no instance buffer changes between views.
export function trimTowers(mesh, tier, coreCount) {
  const { geometry } = mesh
  geometry.computeBoundingBox()
  const box = new THREE.Box3()
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  const ranges = []
  const stride = 16
  const count = mesh.count
  for (let first = 0; first < count; first += stride) {
    const bounds = new THREE.Box3()
    for (let i = first; i < Math.min(first + stride, count); i++) {
      mesh.getMatrixAt(i, matrix)
      bounds.union(box.copy(geometry.boundingBox).applyMatrix4(matrix))
    }
    ranges.push(bounds.expandByScalar(.01))
  }
  mesh.onBeforeRender = (renderer, scene, camera) => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    frustum.setFromProjectionMatrix(matrix)
    // Foliage keeps the main crowns first, with distant leaf cards in
    // a suffix. Switch instance budgets without rebuilding the buffer.
    const limit = tier?.value===0 ? coreCount : count
    let end = limit===count ? ranges.length : Math.ceil(limit/stride)
    while (end && !frustum.intersectsBox(ranges[end - 1])) end--
    mesh.count = Math.min(limit, end * stride)
  }
}
