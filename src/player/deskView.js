import { Frustum, Matrix4 } from 'three'

// A wide seated lens overlaps the bounding spheres of the torso, sleeves
// and legs even when the entire garment is behind the eye or below frame.
// Test their local boxes after posing. Only mask leaf meshes in this pass.
export function deskView(root) {
  const parts = root.getObjectsByProperty('isMesh',true)
    .filter(mesh=>mesh.layers.isEnabled(0) && !mesh.children.length && !mesh.isSkinnedMesh)
  const hidden = []
  const view = new Matrix4(), clip = new Matrix4(), planes = new Frustum()
  function apply(camera) {
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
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
    while (hidden.length) hidden.pop().visible = true
  }
  return {apply,restore}
}
