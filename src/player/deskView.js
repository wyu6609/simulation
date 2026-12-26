import { Frustum, Matrix4 } from 'three'
import { staticRanges } from '../staticRanges.js'

// A wide seated lens overlaps the bounding spheres of the torso, sleeves
// and legs even when the entire garment is behind the eye or below frame.
// Test their local boxes after posing. Only hide leaf meshes in this pass.
export function deskView(root, cushion) {
  const parts = root.getObjectsByProperty('isMesh',true)
    .filter(mesh=>mesh.layers.isEnabled(0) && !mesh.children.length && !mesh.isSkinnedMesh)
  const hidden = []
  const view = new Matrix4(), clip = new Matrix4(), planes = new Frustum()
  // The seat wraps around the eye and the jacket has children (including
  // a mirror-only collar). Test sections in mesh space after each swivel.
  // A layer change skips just the parent draw, leaving its children alone.
  const sections = [root.getObjectByName('Driver full-zip fleece'), cushion]
    .filter(part => part?.isMesh)
    .map(part => ({ part, trim:staticRanges(part.geometry, undefined, 48), active:false }))
  const intersects = box => planes.intersectsBox(box)
  function apply(camera) {
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    for (const entry of sections) {
      const { part, trim } = entry
      if (!part.visible || !part.layers.isEnabled(0)) continue
      entry.active = true
      entry.start = part.geometry.drawRange.start
      entry.count = part.geometry.drawRange.count
      planes.setFromProjectionMatrix(clip.multiplyMatrices(view,part.matrixWorld))
      if (!trim(intersects)) part.layers.disable(0)
    }
    for (const part of parts) {
      if (!part.visible || part.parent?.visible === false) continue
      const geometry = part.geometry
      // Three includes morph targets in the local bounds of the hands.
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      planes.setFromProjectionMatrix(clip.multiplyMatrices(view,part.matrixWorld))
      if (planes.intersectsBox(geometry.boundingBox)) continue
      part.visible = false
      hidden.push(part)
    }
  }
  function restore() {
    for (const entry of sections) if (entry.active) {
      entry.part.layers.enable(0)
      entry.part.geometry.setDrawRange(entry.start,entry.count)
      entry.active = false
    }
    while (hidden.length) hidden.pop().visible = true
  }
  return {apply,restore}
}
