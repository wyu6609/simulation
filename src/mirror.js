import * as THREE from 'three'
import { bathroomDoorX } from './pocket.js'

const x = 7.246, y = 1.635, z = 5.87, halfWidth = 0.605, halfHeight = 0.55
// Allow for rounding of animation frame timestamps on 30/60/120 Hz screens.
const activeInterval = 1000 / 30 - 0.5
const idleInterval = 1000 / 15 - 0.5
const bounds = new THREE.Box3(
  new THREE.Vector3(x, y - halfHeight, z - halfWidth),
  new THREE.Vector3(x, y + halfHeight, z + halfWidth),
)

// Check the horizontal span of the glass at each partition. No second
// pass when facing the vanity through a solid bedroom or foyer wall.
export function mirrorInSight(eye, pocket) {
  if (eye.x >= x || (eye.x >= 3.45 && eye.z <= 4.35)) return false
  if (pocket?.closed && eye.x <= bathroomDoorX) return false
  function through(wall, from, to) {
    if (eye.x >= wall) return true
    const fraction = (wall - eye.x) / (x - eye.x)
    const center = eye.z + (z - eye.z) * fraction
    return center + halfWidth * fraction > from && center - halfWidth * fraction < to
  }
  // A shallow approach must clear both faces of the hallway partition.
  return through(bathroomDoorX - 0.06, 5.46, 6.52) &&
    through(bathroomDoorX, 5.46, pocket?.edge ?? 6.4075) && through(3.45, 4.62, 6.38)
}

// Reflect the eye across the glass. An off-center frustum through the four
// mirror edges gives every pixel of the target to the mirror at any angle.
export function alignReflection(camera, eye) {
  aimMirror(camera, eye, x, y, z, -Math.PI / 2, halfWidth, halfHeight)
}

// The two upright mirrors use the same asymmetric projection. Their local
// horizontal axis is reversed in the texture so lettering reads backwards.
export function aimMirror(camera, eye, cx, cy, cz, angle, w, h) {
  const nx = Math.sin(angle), nz = Math.cos(angle)
  const dx = eye.x - cx, dz = eye.z - cz
  const distance = dx * nx + dz * nz
  if (distance <= 0.01) return false
  camera.position.set(eye.x - 2 * distance * nx, eye.y, eye.z - 2 * distance * nz)
  camera.rotation.y = angle + Math.PI
  camera.near = distance
  camera.far = 32
  const u = dx * nz - dz * nx, v = cy - eye.y
  camera.projectionMatrix.makePerspective(u - w, u + w, v + h, v - h, distance, camera.far)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  return true
}

export function createMirror(scene, touch, pocket, fixtures) {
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
  const glass = scene.getObjectByName('Tub slider')
  const lastEye = new THREE.Vector3()
  const lastRotation = new THREE.Quaternion()
  let lastPass = -Infinity, lastCabinet = -Infinity, edge, revision, slide
  function invalidate() {
    lastPass = lastCabinet = -Infinity
  }
  // The cabinet is visited first. On phones let the larger mirror win a
  // tie, then let the older texture go first so neither can starve at low
  // frame rates. A new face needs an image immediately, even on a tie.
  function reserveCabinetPass(now, newFace, swinging) {
    if (!newFace && now >= lastCabinet && lastCabinet !== -Infinity) {
      if (now - lastCabinet < (touch && !swinging ? idleInterval : activeInterval)) return false
      if (touch && surface.visible && lastPass <= lastCabinet && now - lastPass >= activeInterval) return false
    }
    lastCabinet = now
    return true
  }
  function render(renderer, eye, inView, prepare, now, orientation) {
    if (!inView) {
      surface.visible = false
      return false
    }
    // Leave the texture on the glass between passes. Ignore only the
    // sub-millimetre residual of the camera bob after walking stops.
    if (surface.visible && now >= lastPass && lastPass !== -Infinity &&
        edge === pocket?.edge && revision === fixtures?.revision && slide === glass?.position.x &&
        !renderer.shadowMap?.needsUpdate) {
      const moving = lastEye.distanceToSquared(eye) >= 1e-10 || (orientation && !lastRotation.equals(orientation))
      if (touch) {
        if (lastCabinet === now || now - lastPass < (moving ? activeInterval : idleInterval)) return false
      } else if (!moving && now - lastPass < activeInterval) return false
    }
    surface.visible = false
    alignReflection(reflected, eye)
    // Reflected sight lines can reach past the main camera's field of view.
    prepare?.(reflected, renderer.shadowMap?.needsUpdate, true)
    const previous = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(target)
      renderer.render(scene, reflected)
    } finally {
      renderer.setRenderTarget(previous)
    }
    lastEye.copy(eye)
    if (orientation) lastRotation.copy(orientation)
    lastPass = now
    edge = pocket?.edge
    revision = fixtures?.revision
    slide = glass?.position.x
    surface.visible = true
    return true
  }
  return {
    surface,
    visible: (eye, frustum) => frustum.intersectsBox(bounds) && mirrorInSight(eye, pocket),
    invalidate,
    reserveCabinetPass,
    render,
  }
}
