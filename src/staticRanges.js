import * as THREE from 'three'

const ranges = new WeakMap()
const step = 12
const local = new THREE.Ray()
const inverse = new THREE.Matrix4()

// Reuse the rendering bounds for hover and tap occlusion. Only test blocks
// inside the current draw range. Three still tests the original triangles,
// including face winding, layers and world-space near/far limits.
export function blocksRay(mesh, raycaster, hits) {
  const g = mesh.geometry
  const cache = ranges.get(g)
  if (!cache || mesh.raycast !== THREE.Mesh.prototype.raycast ||
      mesh.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition ||
      g.morphAttributes.position || Array.isArray(mesh.material) || g.drawRange.start % 3 ||
      g.attributes.position !== cache.positions || g.index !== cache.index ||
      cache.positions.version !== cache.positionVersion || g.index?.version !== cache.indexVersion) {
    return raycaster.intersectObject(mesh, false, hits).length > 0
  }
  const { blocks, groups } = cache
  const { start, count } = g.drawRange
  const end = start + count
  local.copy(raycaster.ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert())
  if (g.boundingBox && !local.intersectsBox(g.boundingBox)) return false
  try {
    for (let i = 0; i < blocks.length && blocks[i].start < end; i++) {
      if (groups.length && i % step === 0 && !local.intersectsBox(groups[i / step])) {
        i += step - 1
        continue
      }
      const block = blocks[i]
      if (block.end <= start || !local.intersectsBox(block.box)) continue
      const first = Math.max(block.start, start)
      g.setDrawRange(first, Math.min(block.end, end) - first)
      if (raycaster.intersectObject(mesh, false, hits).length) return true
    }
    return false
  } finally {
    g.setDrawRange(start, count)
  }
}

// Keep a single draw for each static batch. Group the selected opaque batches
// spatially once, before upload. The original order is kept for transparency.
// At render time only the two ends of the draw range can change.
export function staticRanges(geometry, order, triangles = order ? 24 : 96) {
  const positions = geometry.attributes.position
  const index = geometry.index
  const count = index?.count ?? positions.count
  if (!Number.isInteger(triangles) || triangles < 1) throw new RangeError('Expected a positive triangle block size')
  const span = triangles * 3
  const blocks = []
  const point = new THREE.Vector3()
  for (let start = 0; start < count; start += span) {
    const box = new THREE.Box3()
    const end = Math.min(count, start + span)
    for (let i = start; i < end; i++) {
      box.expandByPoint(point.fromBufferAttribute(positions, index ? index.getX(i) : i))
    }
    box.expandByScalar(0.0001)
    blocks.push({ box, start, end, rank: order?.(box) })
  }
  if (order && index) {
    blocks.sort((a, b) => a.rank - b.rank)
    const ids = index.array.slice()
    let cursor = 0
    for (const block of blocks) {
      const start = cursor
      for (let i = block.start; i < block.end; i++) index.array[cursor++] = ids[i]
      block.start = start
      block.end = cursor
    }
    index.needsUpdate = true
  }
  // Reject several adjacent blocks together. Only the boundaries need
  // the fine tests when a narrow phone frustum clips a large mesh.
  const groups = []
  if (blocks.length > 2 * step) {
    for (let i = 0; i < blocks.length; i++) {
      if (i % step === 0) groups.push(new THREE.Box3())
      groups[groups.length - 1].union(blocks[i].box)
    }
  }
  if (positions.isBufferAttribute) {
    ranges.set(geometry, { blocks, groups, positions, index, positionVersion: positions.version, indexVersion: index?.version })
  }
  return function trim(visible) {
    let first = 0, last = blocks.length - 1
    if (groups.length) {
      let low = 0, high = groups.length - 1
      while (low <= high && !visible(groups[low])) low++
      while (high > low && !visible(groups[high])) high--
      first = low * step
      last = Math.min(last, (high + 1) * step - 1)
    }
    while (first <= last && !visible(blocks[first].box)) first++
    while (last > first && !visible(blocks[last].box)) last--
    if (first > last) return false
    geometry.setDrawRange(blocks[first].start, blocks[last].end - blocks[first].start)
    return true
  }
}
