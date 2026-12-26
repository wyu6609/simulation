import { BufferAttribute, DataUtils, Float16BufferAttribute, Vector4 } from 'three'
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

// A collapsed corner of an eyelid or lip only touches a zero-area
// triangle. Borrow the normal from the adjoining row at the same point.
// Welding the vertices would also weld their distinct morph targets.
function cornerNormal(position, normal, i) {
  for (let step = 1; step < position.count; step++) {
    for (const j of [i - step, i + step]) {
      if (j < 0 || j >= position.count) continue
      if (position.getX(i) === position.getX(j) && position.getY(i) === position.getY(j) &&
          position.getZ(i) === position.getZ(j)) {
        normal.copyAt(i, normal, j)
        return
      }
    }
  }
}

// Pack after smoothing seams and building the rig. The GPU decodes both
// formats during vertex fetch. FP16 retains the knit highlights above 1.
export function packSurface(geometry) {
  const { normal, position, color } = geometry.attributes
  if (normal.array instanceof Float32Array) {
    const data = new Int16Array(normal.array.length)
    for (let i = 0; i < data.length; i += 3) {
      if (!normal.array[i] && !normal.array[i+1] && !normal.array[i+2]) cornerNormal(position, normal, i/3)
      for (let j = i; j < i + 3; j++) data[j] = Math.round(normal.array[j] * 32767)
    }
    geometry.setAttribute('normal', new BufferAttribute(data, 3, true))
  }
  if (color.array instanceof Float32Array) {
    const packed = new Float16BufferAttribute(color.array.length, color.itemSize)
    for (let i = 0; i < color.array.length; i++) packed.array[i] = DataUtils.toHalfFloat(color.array[i])
    geometry.setAttribute('color', packed)
  }
}

const viewport = new Vector4()
const distantView = new WeakMap()
function isDistant(renderer, scene, camera) {
  let view = distantView.get(camera)
  if (!view) {
    view = { reduced: false }
    distantView.set(camera, view)
  }
  // Three increments frame per render pass, including each mirror, and
  // replaces its counter object on context restore. Read the viewport once
  // for all surfaces of the same actor in this pass.
  const pass = renderer.info?.render
  if (pass?.frame !== undefined && view.pass === pass && view.frame === pass.frame) return view.reduced
  view.pass = pass
  view.frame = pass?.frame
  const e = camera.matrixWorldInverse.elements
  const depth = -(e[2] * islandSeat.x + e[6] * (islandSeat.y + 0.35) + e[10] * islandSeat.z + e[14])
  const focal = renderer.getCurrentViewport(viewport).w * camera.projectionMatrix.elements[5] * 0.5
  // Keep every detail above roughly 50 pixels from chin to crown. Allow
  // for the seated lean towards the keyboard instead of testing the hips.
  // A small hysteresis band avoids toggling at each step of the walk.
  const threshold = scene?.userData?.lowPower ? (view.reduced ? 490 : 450) : (view.reduced ? 250 : 230)
  view.reduced = camera.isPerspectiveCamera && focal < (depth - 0.36) * threshold
  return view.reduced
}

export function attachDetail(mesh) {
  if (!mesh.isMesh) return
  const { geometry } = mesh
  packSurface(geometry)
  const full = geometry.drawRange.count
  const distant = geometry.index.count - full
  if (!distant) return
  // Use the active render target and projection. A small bathroom mirror
  // and the main view can see the same person at very different scales.
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const start = isDistant(renderer, scene, camera) ? full : 0
    const count = start ? distant : full
    if (geometry.drawRange.start !== start || geometry.drawRange.count !== count) geometry.setDrawRange(start, count)
  }
}
