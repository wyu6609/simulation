import * as THREE from 'three'

// Keep the orbit below the tabletop and inside the open space between the
// chair and desk leg. The player's seat or standing position is never moved.
export function createPCView(glass) {
  const target = glass.parent.localToWorld(new THREE.Vector3(0, 0.245, 0))
  let angle, height
  function reset() {
    angle = 0.94
    height = 0.17
  }
  reset()
  return {
    reset,
    turn(dx, dy) {
      angle = THREE.MathUtils.clamp(angle + dx, 0.28, 1.32)
      height = THREE.MathUtils.clamp(height + dy * 0.45, 0.13, 0.38)
    },
    apply(camera) {
      camera.position.set(target.x - Math.sin(angle) * 0.78, height, target.z + Math.cos(angle) * 0.78)
      camera.lookAt(target)
      const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.52, 0.44 / camera.aspect)))
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    },
  }
}
