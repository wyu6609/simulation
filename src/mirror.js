import { mirrorOutput, useDisplayMirrors } from './mirrorOutput.js'
import * as THREE from 'three'
import { bathroomDoorX } from './pocket.js'
import { activeInterval, mirrorBudget } from './renderTiers.js'
export { mirrorBudget }

const x = 7.246, y = 1.635, z = 5.87, halfWidth = 0.605, halfHeight = 0.55

const bounds = new THREE.Box3(
  new THREE.Vector3(x, y - halfHeight, z - halfWidth),
  new THREE.Vector3(x, y + halfHeight, z + halfWidth),
)

// Project the jambs onto the glass. A ray must pass through every
// opening at the same point on the mirror, not just graze each wall
// somewhere in a wider camera frustum.
function through(span, eye, wall, from, to) {
  if (eye.x >= wall) return true
  const inverse = (x - eye.x) / (wall - eye.x)
  span.x = Math.max(span.x, eye.z + (from - eye.z) * inverse)
  span.y = Math.min(span.y, eye.z + (to - eye.z) * inverse)
  return span.y > span.x
}

function clipJambs(span, eye, pocket) {
  if (eye.x >= x || (eye.x >= 3.45 && eye.z <= 4.35)) return false
  if (pocket?.closed && eye.x <= bathroomDoorX) return false
  span.set(z - halfWidth, z + halfWidth)
  return through(span, eye, bathroomDoorX - 0.06, 5.46, 6.52) &&
    through(span, eye, bathroomDoorX, 5.46, pocket?.edge ?? 6.4075) && through(span, eye, 3.45, 4.62, 6.38)
}

// Bound the cabinet's swung edge at each opening. Because the cabinet
// faces across the room, a visible bathroom can still hide all its glass.
function rimThrough(eye, center, dx, dz, wall, from, to) {
  if (eye.x >= wall) return true
  const x = center.x - eye.x, z = center.z - eye.z
  const a = eye.z + (wall - eye.x) * (z - dz) / (x - dx)
  const b = eye.z + (wall - eye.x) * (z + dz) / (x + dx)
  return Math.max(a, b) >= from && Math.min(a, b) <= to
}

const sightline = new THREE.Vector2()
export function mirrorInSight(eye, pocket) {
  return clipJambs(sightline, eye, pocket)
}

// Reflect the eye across the glass. An off-center frustum through the four
// mirror edges gives every pixel of the target to the mirror at any angle.
export function alignReflection(camera, eye, target) {
  aimMirror(camera, eye, x, y, z, -Math.PI / 2, halfWidth, halfHeight, target)
}

// The two upright mirrors use the same asymmetric projection. Their local
// horizontal axis is reversed in the texture so lettering reads backwards.
export function aimMirror(camera, eye, cx, cy, cz, angle, w, h, target) {
  const nx = Math.sin(angle), nz = Math.cos(angle)
  const dx = eye.x - cx, dz = eye.z - cz
  const distance = dx * nx + dz * nz
  if (distance <= 0.01) return false
  camera.position.set(eye.x - 2 * distance * nx, eye.y, eye.z - 2 * distance * nz)
  camera.rotation.y = angle + Math.PI
  camera.near = distance
  camera.far = 32
  const u = dx * nz - dz * nx, v = cy - eye.y
  // Clip the projection and viewport together. Each retained texel still
  // samples exactly the same ray as in a full reflection.
  let left = u - w, right = u + w, top = v + h, bottom = v - h
  if (target?.scissorTest) {
    const rect = target.viewport
    const width = target.width * Math.abs(target.texture.repeat.x)
    const height = target.height * target.texture.repeat.y
    left += 2 * w * rect.x / width
    bottom += 2 * h * rect.y / height
    right = left + 2 * w * rect.z / width
    top = bottom + 2 * h * rect.w / height
  }
  camera.projectionMatrix.makePerspective(left, right, top, bottom, distance, camera.far)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  return true
}

// Bound the visible part of the vanity in reflection texture space.
// Its U axis points toward -Z. For each frustum plane, maximize distance
// along one axis to obtain a conservative bound on the other.
function visibleGlass(frustum, size, rect, span) {
  let left = (z + halfWidth - span.y) / (2 * halfWidth)
  let right = (z + halfWidth - span.x) / (2 * halfWidth)
  let bottom = 0, top = 1
  for (const { normal: n, constant } of frustum.planes) {
    const d = n.x * x + n.y * (y - halfHeight) + n.z * (z + halfWidth) + constant
    const a = -2 * halfWidth * n.z, b = 2 * halfHeight * n.y
    const dx = -d - Math.max(b * bottom, b * top)
    if (a > 1e-8) left = Math.max(left, dx / a)
    if (a < -1e-8) right = Math.min(right, dx / a)
    const dy = -d - Math.max(a * left, a * right)
    if (b > 1e-8) bottom = Math.max(bottom, dy / b)
    if (b < -1e-8) top = Math.min(top, dy / b)
    if (left >= right || bottom >= top) return false
  }
  // Include the neighbors sampled by the linear texture filter.
  rect.set(Math.max(0, Math.floor(size * left) - 2), Math.max(0, Math.floor(size * bottom) - 2),
    Math.min(size, Math.ceil(size * right) + 2), Math.min(size, Math.ceil(size * top) + 2))
  return true
}

export function createMirror(scene, touch, pocket, fixtures) {
  const span = new THREE.Vector2()
  let size = mirrorBudget(scene.userData.tier, touch, scene.userData.constrained).vanity
  const target = new THREE.WebGLRenderTarget(size, size, { samples: touch || size <= 320 ? 0 : 2 })
  const required = new THREE.Vector4(0, 0, size, size)
  const viewport = target.viewport
  let extent = size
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
  let lastFrame
  function prepareOutput(renderer) {
    mirrorOutput(target, surface.material, useDisplayMirrors(touch, scene.userData.tier, renderer))
  }
  function invalidate() {
    lastFrame = undefined
    lastPass = lastCabinet = -Infinity
  }
  function covered() {
    return required.x >= viewport.x && required.y >= viewport.y &&
      required.z <= viewport.x + viewport.z && required.w <= viewport.y + viewport.w
  }
  function cabinetInSight(eye, center, dx, dz) {
    return eye.x > bathroomDoorX || (!pocket?.closed &&
      rimThrough(eye, center, dx, dz, bathroomDoorX - 0.06, 5.46, 6.52) &&
      rimThrough(eye, center, dx, dz, bathroomDoorX, 5.46, pocket?.edge ?? 6.4075) &&
      rimThrough(eye, center, dx, dz, 3.45, 4.62, 6.38))
  }
  // The cabinet is visited first. On phones let the larger mirror win a
  // tie, then let the older texture go first so neither can starve at low
  // frame rates. A new face needs an image immediately, even on a tie.
  // At low frame rates a slow reflection can itself exhaust the refresh
  // interval. Give the eye a frame off after either mirror, with a maximum
  // age for each cached image. New glass and state changes bypass this.
  function recovering() {
    return touch && scene.userData.tier === 0 && scene.userData.constrained &&
      (lastFrame === lastPass || lastFrame === lastCabinet)
  }
  function reserveCabinetPass(now, newFace, swinging, eye) {
    const { share, moving: movingInterval, idle } = mirrorBudget(scene.userData.tier, touch, scene.userData.constrained)
    if (!newFace && now >= lastCabinet && lastCabinet !== -Infinity) {
      // Through the hall the side pane is almost edge-on. Share its
      // refreshes with the vanity, but keep a swinging door responsive.
      let interval = activeInterval
      if (share && !swinging) {
        if (recovering() && now - lastCabinet < 225) return false
        interval = idle
        if (eye.x < 3.45) interval *= 4
        else if (eye.x < bathroomDoorX && touch && scene.userData.tier <= 2) interval *= 2
      }
      if (now - lastCabinet < interval) return false
      if (share && surface.visible &&
          (!covered() || (lastPass <= lastCabinet && now - lastPass >= movingInterval))) return false
    }
    lastCabinet = now
    return true
  }
  function render(renderer, eye, inView, prepare, now, orientation) {
    const recover = recovering()
    lastFrame = now
    if (!inView) {
      surface.visible = false
      return false
    }
    const { share, moving: movingInterval, idle } = mirrorBudget(scene.userData.tier, touch, scene.userData.constrained)
    // Leave the texture on the glass between passes. Ignore only the
    // sub-millimetre residual of the camera bob after walking stops.
    const cached = covered()
    if (cached && surface.visible && now >= lastPass && lastPass !== -Infinity &&
        edge === pocket?.edge && revision === fixtures?.revision && slide === glass?.position.x &&
        !renderer.shadowMap?.needsUpdate) {
      const moving = lastEye.distanceToSquared(eye) >= 1e-10 || (orientation && !lastRotation.equals(orientation))
      if (share) {
        if (recover && now - lastPass < 150) return false
        let interval = moving ? movingInterval : idle
        // In the hall the reflected head is at least 4.5 m away. A
        // straight approach moves the image very little. Reuse it for an
        // extra beat, but follow lateral motion, head turns and newly
        // exposed texels at the normal cadence.
        if (eye.x < 3.45) interval *= 3
        else if (touch && scene.userData.tier <= 2 && moving &&
            eye.x < bathroomDoorX && lastEye.x < bathroomDoorX &&
            Math.abs(eye.z - lastEye.z) < .012 && Math.abs(eye.y - lastEye.y) < .012 &&
            Math.abs(eye.x - lastEye.x) < .14 &&
            (!orientation || Math.abs(orientation.dot(lastRotation)) > .9999)) {
          interval = Math.min(idle, 2 * movingInterval)
        }
        if (lastCabinet === now || now - lastPass < interval) return false
      } else if (!moving && now - lastPass < activeInterval) return false
    }
    // If a turn exposes uncached texels, expand the guard for this refresh.
    const rapid = !cached && surface.visible && now - lastPass < movingInterval
    const guard = scene.userData.tier <= 1 ? (rapid ? extent / 4 : 24) : touch ? (rapid ? extent : 16) : 2
    surface.visible = false
    const left = Math.max(0, required.x - guard), bottom = Math.max(0, required.y - guard)
    // A spare texel past the far edges keeps bilinear sampling inside the
    // rendered region when using just one quadrant of the texture.
    const limit = extent < size ? extent + 1 : size
    viewport.set(left, bottom, Math.min(limit, required.z + guard) - left, Math.min(limit, required.w + guard) - bottom)
    target.scissor.copy(viewport)
    target.scissorTest = viewport.z < size || viewport.w < size
    alignReflection(reflected, eye, target)
    reflected.userData.distantPortrait = touch && scene.userData.tier <= 2 && eye.x < bathroomDoorX
    // Reflected sight lines can reach past the main camera's field of view.
    prepare?.(reflected, renderer.shadowMap?.needsUpdate, true)
    const previous = renderer.getRenderTarget()
    try {
      prepareOutput(renderer)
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
  function visible(eye, frustum) {
    if (!frustum.intersectsBox(bounds) || !clipJambs(span, eye, pocket)) return false
    const { vanity: next, share } = mirrorBudget(scene.userData.tier, touch, scene.userData.constrained)
    // Beyond the foyer the vanity occupies a fraction of the phone
    // screen. Reuse the same allocation, with a dead band at the boundary.
    const distant = share && eye.x < (extent < size ? 2.9 : 2.5)
    const nextExtent = distant ? next / 2 : next
    if (!visibleGlass(frustum, nextExtent, required, span)) return false
    if (next !== size || nextExtent !== extent) {
      if (next !== size) {
        size = next
        target.samples = touch || size <= 320 ? 0 : 2
        target.setSize(size, size)
      }
      extent = nextExtent
      target.texture.repeat.set(-extent / size, extent / size)
      target.texture.offset.x = extent / size
      surface.visible = false
      lastPass = -Infinity
    }
    return true
  }
  return {
    surface, visible, prepareOutput,
    invalidate,
    release() {
      surface.visible = false
      invalidate()
      target.dispose()
    },
    cabinetInSight, reserveCabinetPass,
    render,
  }
}
