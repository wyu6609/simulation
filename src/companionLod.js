import { Vector4 } from 'three'
import { islandSeat } from './island.js'

// Keep the end of each row and the original winding. Every selected vertex
// still has its full-resolution normals, joint weights, colors and morphs.
export function distantGrid(ids, first, columns, rows, dx, dy = 1) {
  const stride = columns + 1
  for (let j = 0; j < rows; j += dy) {
    const down = Math.min(rows - j, dy) * stride
    for (let i = 0; i < columns; i += dx) {
      const a = first + j * stride + i
      const b = a + Math.min(columns - i, dx)
      ids.push(a, b, a + down, b, b + down, a + down)
    }
  }
}

export function finishSurface(geometry, full, distant) {
  geometry.setIndex(full)
  geometry.computeVertexNormals()
  // Two ranges of the same static index buffer. Switching views never
  // uploads new buffers or duplicates the animated vertex attributes.
  if (distant.length < full.length) geometry.setIndex(full.concat(distant))
  geometry.setDrawRange(0, full.length)
}

const viewport = new Vector4()
const distantView = new WeakMap()
export function attachDetail(mesh) {
  if (!mesh.isMesh) return
  const { geometry } = mesh
  const full = geometry.drawRange.count
  const distant = geometry.index.count - full
  if (!distant) return
  // Use the active render target and projection. A small bathroom mirror
  // and the main view can see the same person at very different scales.
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const e = camera.matrixWorldInverse.elements
    const depth = -(e[2] * islandSeat.x + e[6] * (islandSeat.y + 0.35) + e[10] * islandSeat.z + e[14])
    const focal = renderer.getCurrentViewport(viewport).w * camera.projectionMatrix.elements[5] * 0.5
    // Keep every detail above roughly 50 pixels from chin to crown. Allow
    // for the seated lean towards the keyboard instead of testing the hips.
    // A small hysteresis band avoids toggling at each step of the walk.
    const wasDistant = distantView.get(camera)
    const reduced = camera.isPerspectiveCamera && focal < (depth - 0.36) * (wasDistant ? 250 : 230)
    if (wasDistant !== reduced) distantView.set(camera, reduced)
    if (reduced) geometry.setDrawRange(full, distant)
    else geometry.setDrawRange(0, full)
  }
}
