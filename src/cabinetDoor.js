import { mirrorOutput, useDisplayMirrors } from './mirrorOutput.js'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { aimMirror, mirrorBudget } from './mirror.js'

const hingeX = 7.216, hingeZ = 5.315, height = 1.645
const width = 0.476, halfGlass = width / 2 - 0.01
const caseBounds = new THREE.Box3(new THREE.Vector3(6.732, 1.15, 5.17), new THREE.Vector3(7.222, 2.14, 5.343))
const open = { id: 'cabinet', label: 'Open cabinet' }
const close = { id: 'cabinet', label: 'Close cabinet' }

export function createCabinetDoor(scene, touch, mirror) {
  const door = new THREE.Group()
  door.name = 'Medicine cabinet'
  door.position.set(hingeX, height, hingeZ)
  scene.add(door)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.984, 0.018), new THREE.MeshLambertMaterial({ color: 0xffffff }))
  panel.position.x = -width / 2
  // Both hinges, the two standoffs and the grip share one finish and pivot.
  const parts = []
  function box(x, y, z, w, h, d) {
    parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  }
  for (const side of [-1, 1]) {
    box(-0.003, side * 0.358, -0.006, 0.016, 0.064, 0.02)
    box(-0.459, side * 0.054, 0.023, 0.012, 0.013, 0.03)
  }
  box(-0.459, 0, 0.039, 0.014, 0.126, 0.012)
  door.add(panel, new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color: 0xc8d1d3 })))

  // The outer face is glass. The solid white panel forms the interior.
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2 * halfGlass, 0.963),
    new THREE.MeshBasicMaterial({ color: 0xe9f3ff }))
  pane.name = 'Cabinet mirror'
  pane.position.set(-width / 2, 0, 0.01)
  pane.visible = false
  door.add(pane)
  door.updateMatrixWorld()
  // The hinge refreshes this whole subtree whenever its angle changes.
  door.userData.reusePose = true
  const camera = new THREE.PerspectiveCamera()
  camera.layers.enable(1)
  const center = new THREE.Vector3()
  const aim = new THREE.Ray()
  const point = new THREE.Vector3()
  const inverse = new THREE.Matrix4()
  const doorBounds = new THREE.Box3(new THREE.Vector3(-width, -0.49, -0.011), new THREE.Vector3(0, 0.49, 0.046))
  const localRay = new THREE.Ray()
  let target, progress = 0, opened = false

  function nearby(player, ray) {
    const { x, y, z, pitch, yaw } = player
    if (x < 5.3 || z < 5.33 || Math.hypot(x - 6.98, z - 5.315) > 1.58) return null
    if (!ray) {
      aim.origin.set(x, y, z)
      aim.direction.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      ray = aim
    }
    // Keep the shelves clickable after the mirror has swung out of the way.
    if (!ray.intersectsBox(caseBounds)) {
      inverse.copy(door.matrixWorld).invert()
      if (!localRay.copy(ray).applyMatrix4(inverse).intersectBox(doorBounds, point)) return null
    }
    return opened ? close : open
  }

  function update(dt, instant) {
    const next = THREE.MathUtils.clamp(progress + (opened ? 1 : -1) * dt / 0.42, 0, 1)
    if (next === progress) return
    progress = instant ? Number(opened) : next
    door.rotation.y = 1.52 * THREE.MathUtils.smoothstep(progress, 0, 1)
    door.updateMatrixWorld()
    // A mobile swing shares the regular reflection budget. Snap both
    // textures to the exact final angle, including instant door toggles.
    if (!touch || progress === 0 || progress === 1) mirror.invalidate()
  }

  function render(renderer, eye, frustum, prepare, now) {
    // The solid door follows the bathroom shelves through the doorway.
    // Only skip the reflection when the glass is offscreen or edge-on.
    if (!door.visible) {
      pane.visible = false
      return false
    }
    const angle = door.rotation.y
    const c = Math.cos(angle), s = Math.sin(angle)
    const distance = (eye.x - hingeX) * s + (eye.z - hingeZ) * c
    if (distance < 0.033) {
      pane.visible = false
      return false
    }
    // The handle and back panel can enter view while the glass itself
    // is still completely behind a frustum plane. Bound its moving rim.
    center.setFromMatrixPosition(pane.matrixWorld)
    if (!mirror.cabinetInSight(eye, center, c * halfGlass, -s * halfGlass)) {
      pane.visible = false
      return false
    }
    if (frustum.planes) {
      for (const plane of frustum.planes) {
        const n = plane.normal
        const radius = halfGlass * Math.abs(c * n.x - s * n.z) + 0.4815 * Math.abs(n.y)
        if (plane.distanceToPoint(center) < -radius - .001) {
          pane.visible = false
          return false
        }
      }
    }
    const size = mirrorBudget(scene.userData.tier, touch).cabinet
    const newFace = !pane.visible || target?.width !== size || renderer.shadowMap.needsUpdate
    if (!mirror.reserveCabinetPass(now, newFace, progress > 0 && progress < 1, eye)) return false
    aimMirror(camera, eye, center.x, center.y, center.z, angle, halfGlass, 0.4815)
    if (!target) {
      target = new THREE.WebGLRenderTarget(size, size * 2)
      target.texture.repeat.x = -1
      target.texture.offset.x = 1
      pane.material.map = target.texture
      pane.material.needsUpdate = true
    } else if (target.width !== size) target.setSize(size, size * 2)
    // Avoid a reflected view of a previous frame of the perpendicular mirror.
    const previous = renderer.getRenderTarget()
    const vanityVisible = mirror.surface.visible
    mirror.surface.visible = pane.visible = false
    try {
      prepare(camera, renderer.shadowMap.needsUpdate, true)
      mirrorOutput(target, pane.material, useDisplayMirrors(touch, scene.userData.tier, renderer))
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(previous)
      mirror.surface.visible = vanityVisible
    }
    pane.visible = true
    return true
  }
  function release() {
    pane.visible = false
    target?.dispose()
  }
  return { nearby, release, toggle() { opened = !opened }, update, render }
}
