import * as THREE from 'three'
import { registerVariants } from './disposeRooms.js'

// Keep the same vertex samples, colours and bone influences. Join every
// other meridian and latitude, preserving the seam, poles and winding.
// Keep all the back's latitudes so narrow tabby stripes don't disappear.
function distantIndex(triangles, spheres, solidCount) {
  const ids = []
  let next = 0
  for (const { start, count, offset, width, height, keepRows, sheet } of spheres) {
    while (next < start) ids.push(triangles[next++])
    next += count
    // Drop the fine guard hairs and whiskers at a distance. Parametric
    // sheets use a different winding from Three's sphere primitives.
    if (sheet && width <= 6) continue
    // Distant toes and whisker dots occupy just a few pixels. Keep at
    // least four meridians even on the smallest seven-segment pads.
    const dx = width >= 7 ? 2 : 1
    const dy = keepRows ? 1 : 2
    for (let y = 0; y < height; y += dy) {
      const bottom = Math.min(height, y + dy)
      const row = offset + y * (width + 1)
      const below = offset + bottom * (width + 1)
      for (let x = 0; x < width; x += dx) {
        const right = Math.min(width, x + dx)
        if (sheet) {
          ids.push(row+x,below+x,row+right,row+right,below+x,below+right)
          continue
        }
        if (y !== 0) ids.push(row + right, row + x, below + right)
        if (bottom !== height) ids.push(row + x, below + x, below + right)
      }
    }
  }
  // Fringe cards occupy only a fraction of a pixel here.
  while (next < solidCount) ids.push(triangles[next++])
  return new THREE.Uint16BufferAttribute(ids, 1)
}

function matches(attribute, samples) {
  if (!attribute || attribute.count !== samples.length) return false
  const { array, itemSize } = attribute
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] !== array[i * itemSize]) return false
  }
  return true
}

// The four coats have different vertex data but the same topology. Share
// the immutable element buffers within this scene when the layouts agree.
export function catIndices() {
  let full, distant, skinIndex, skinWeight
  return (triangles, spheres, joints, solidCount) => {
    if (!matches(full, triangles)) {
      full = new THREE.BufferAttribute(triangles, 1)
      distant = distantIndex(triangles, spheres, solidCount)
    }
    // All vertices are rigid. The pose lives in the skeleton, independent
    // of these read-only bindings. Keep a private layout if a rig diverges.
    if (!matches(skinIndex, joints)) {
      skinIndex = new THREE.BufferAttribute(new Uint8Array(joints.length * 4), 4)
      skinWeight = new THREE.BufferAttribute(new Uint8Array(joints.length * 4), 4, true)
      for (let i = 0; i < joints.length; i++) {
        skinIndex.array[4 * i] = joints[i]
        skinWeight.array[4 * i] = 255
      }
    }
    return { full, distant, skinIndex, skinWeight }
  }
}

export function catDetail(mesh, distant) {
  const near = mesh.geometry
  const far = new THREE.BufferGeometry()
  far.attributes = near.attributes
  far.setIndex(distant)
  registerVariants(mesh,near,far)
  // Interaction uses the original surface, including whiskers and narrow
  // paws, even at the outer edge of the player's reach.
  const pick = mesh.raycast
  mesh.raycast = function (raycaster, hits) {
    if (this !== mesh || mesh.geometry !== far) return pick.call(this, raycaster, hits)
    mesh.geometry = near
    try {
      pick.call(mesh, raycaster, hits)
    } finally {
      mesh.geometry = far
    }
  }
  return (eye, low = false, balanced = false) => {
    // Hysteresis prevents bobbing and small camera moves switching meshes.
    const close = mesh.geometry === far
    const limit = low ? (close ? 1.1 : 1.4) : balanced ? (close ? 1.8 : 2.1) : (close ? 2.5 : 2.9)
    if (mesh.geometry === near || mesh.geometry === far) {
      mesh.geometry = eye && mesh.parent.position.distanceToSquared(eye) > limit * limit ? far : near
    }
  }
}
