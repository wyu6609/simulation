import * as THREE from 'three'

// Keep a single draw for each static batch. Large batches can straddle the
// camera even when most of the triangles are outside the visible room.
// Bounds cover complete triangles in the original order, so no index data
// has to be sorted, copied, or uploaded when the view changes.
const span = 96 * 3
export function staticRanges(geometry) {
  const positions = geometry.attributes.position
  const index = geometry.index
  const count = index?.count ?? positions.count
  const blocks = []
  const point = new THREE.Vector3()
  for (let start = 0; start < count; start += span) {
    const box = new THREE.Box3()
    const end = Math.min(count, start + span)
    for (let i = start; i < end; i++) {
      box.expandByPoint(point.fromBufferAttribute(positions, index ? index.getX(i) : i))
    }
    blocks.push(box.expandByScalar(0.0001))
  }
  // Trim the two ends only. Internal gaps cost fewer draws this way.
  return function trim(visible) {
    let first = 0, last = blocks.length - 1
    while (first <= last && !visible(blocks[first])) first++
    while (last > first && !visible(blocks[last])) last--
    if (first > last) return false
    geometry.setDrawRange(first * span, Math.min(count, (last + 1) * span) - first * span)
    return true
  }
}
