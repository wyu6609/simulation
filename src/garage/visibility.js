import { behindColumn, pearlOcclusion } from './occlusion.js'
import { Box3, Frustum, Matrix4, Vector3 } from 'three'

// These are *world* bounds for the fixed stalls. Keep room for a fully
// raised hood, hatch, all four open doors and the raised suspension.
export function garageSight(vehicle, parked) {
  const frustum = new Frustum(), vp = new Matrix4()
  const z = vehicle.position.z
  const outline = new Box3(new Vector3(-2.35,-.05,z-3.7), new Vector3(2.35,2.6,z+2.53))
  const plume = new Box3(new Vector3(-1.6,-.4,z-4.35),new Vector3(1.6,1.65,z-1.65))
  const bounds = parked.map(car=>new Box3().setFromObject(car))
  const detail = pearlOcclusion(vehicle)
  const eye = new Vector3()
  let visible = true, crop = false
  function update(camera,tier,constrained=false) {
    // Exact closed-panel clipping is also safe for Low and pressured Auto Medium.
    crop = tier <= 1 || (tier === 2 && constrained)
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    eye.copy(camera.position)
    visible = frustum.intersectsBox(outline) && !behindColumn(eye,outline)
  }
  function apply(panels) {
    vehicle.visible = visible
    if (visible) detail.apply(eye,panels,crop ? frustum : null)
    for (let i=0;i<parked.length;i++) {
      parked[i].visible = frustum.intersectsBox(bounds[i]) && !behindColumn(eye,bounds[i])
    }
  }
  // Also used by mirror passes and the door picker. Never let the previous
  // player's eye cull something from another camera's view.
  function restore() {
    detail.restore()
    vehicle.visible = true
    for (let i=0;i<parked.length;i++) parked[i].visible = true
  }
  return {update,apply,restore,get car(){return visible},get exhaust(){return frustum.intersectsBox(plume) && !behindColumn(eye,plume)}}
}
