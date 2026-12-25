import * as THREE from 'three'
import { bathroomDoorX } from './pocket.js'

const x = 7.246, y = 1.635, z = 5.87, halfWidth = 0.605, halfHeight = 0.55
const bounds = new THREE.Box3(
  new THREE.Vector3(x, y - halfHeight, z - halfWidth),
  new THREE.Vector3(x, y + halfHeight, z + halfWidth),
)

// Check the horizontal span of the glass at each partition. No second
// pass when facing the vanity through a solid bedroom or foyer wall.
export function mirrorInSight(eye) {
  if (eye.x >= x || (eye.x >= 3.45 && eye.z <= 4.35)) return false
  function through(wall, from, to) {
    if (eye.x >= wall) return true
    const fraction = (wall - eye.x) / (x - eye.x)
    const center = eye.z + (z - eye.z) * fraction
    return center + halfWidth * fraction > from && center - halfWidth * fraction < to
  }
  // A shallow approach must clear both faces of the hallway partition.
  return through(bathroomDoorX - 0.06, 5.46, 6.52) &&
    through(bathroomDoorX, 5.46, 6.4075) && through(3.45, 4.62, 6.38)
}

// Reflect the eye across the glass. An off-center frustum through the four
// mirror edges gives every pixel of the target to the mirror at any angle.
export function alignReflection(camera, eye) {
  const distance = x - eye.x
  camera.position.set(x + distance, eye.y, eye.z)
  camera.rotation.y = Math.PI / 2
  camera.near = distance
  camera.far = 32
  const u = eye.z - z, v = y - eye.y
  camera.projectionMatrix.makePerspective(u - halfWidth, u + halfWidth, v + halfHeight, v - halfHeight, distance, camera.far)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

export function createMirror(scene, touch) {
  const size = touch ? 384 : 640
  const target = new THREE.WebGLRenderTarget(size, size, { samples: touch ? 0 : 2 })
  target.texture.repeat.x = -1
  target.texture.offset.x = 1
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2, halfHeight * 2),
    new THREE.MeshBasicMaterial({ map: target.texture, color: 0xf4f9ff }),
  )
  surface.name = 'Vanity mirror'
  surface.position.set(x, y, z)
  surface.rotation.y = -Math.PI / 2
  surface.visible = false
  scene.add(surface)
  const reflected = new THREE.PerspectiveCamera()
  reflected.layers.enable(1) // Include the head hidden from the first-person camera.
  function render(renderer, eye, inView, prepare) {
    surface.visible = false
    if (!inView) return
    alignReflection(reflected, eye)
    // Reflected sight lines can reach past the main camera's field of view.
    prepare?.(reflected, renderer.shadowMap?.needsUpdate, true)
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(scene, reflected)
    renderer.setRenderTarget(previous)
    surface.visible = true
  }
  return {
    visible: (eye, frustum) => frustum.intersectsBox(bounds) && mirrorInSight(eye),
    render,
  }
}
