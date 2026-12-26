import * as THREE from 'three'
import { windowCache } from './windowCache.js'
import { windowBounds } from './windowBounds.js'

// Project the full wall of glass to a conservative scissor rectangle. Clip
// against the eye plane before dividing, including at grazing angles.
const opening = [
  [windowBounds.left, windowBounds.bottom], [windowBounds.right, windowBounds.bottom],
  [windowBounds.right, windowBounds.top], [windowBounds.left, windowBounds.top],
].map(([x, y]) => new THREE.Vector4(x, y, 0, 1))
const projected = opening.map(() => new THREE.Vector4())
const vp = new THREE.Matrix4()
const edge = new THREE.Vector4()
const span = new THREE.Vector4()
function extend(p) {
  const x = p.x / p.w, y = p.y / p.w
  span.x = Math.min(span.x, x)
  span.y = Math.max(span.y, x)
  span.z = Math.min(span.z, y)
  span.w = Math.max(span.w, y)
}
export function windowRect(camera, width, height, rect) {
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  for (let i = 0; i < 4; i++) projected[i].copy(opening[i]).applyMatrix4(vp)
  span.set(1,-1,1,-1)
  const near = camera.near
  for (let i = 0; i < 4; i++) {
    const a = projected[i], b = projected[(i + 1) % 4]
    if (a.w >= near) extend(a)
    if ((a.w >= near) !== (b.w >= near)) extend(edge.lerpVectors(a, b, (near - a.w) / (b.w - a.w)))
  }
  const { x:left, y:right, z:bottom, w:top } = span
  if (right <= left || top <= bottom || right <= -1 || left >= 1 || top <= -1 || bottom >= 1) {
    return rect.set(0, 0, 0, 0)
  }
  const x = Math.max(0, Math.floor((1 + left) * width / 2) - 2)
  const y = Math.max(0, Math.floor((1 + bottom) * height / 2) - 2)
  const x1 = Math.min(width, Math.ceil((1 + right) * width / 2) + 2)
  const y1 = Math.min(height, Math.ceil((1 + top) * height / 2) + 2)
  return rect.set(x, y, Math.max(0, x1 - x), Math.max(0, y1 - y))
}

// Separate depth ranges keep piers and rooftops sharp a kilometre away
// without compromising the near clip needed for the player's hands.
export function createWindowPass(renderer, scene, exterior) {
  const far = new THREE.PerspectiveCamera(58, 1, 6, 16000)
  const rect = new THREE.Vector4()
  const size = new THREE.Vector2()
  let cache, hudson
  function renderWindow(camera, updateShore) {
    renderer.getDrawingBufferSize(size)
    windowRect(camera, size.x, size.y, rect)
    if (!rect.z || !rect.w) return renderer.render(scene, camera)
    far.position.copy(camera.position)
    far.quaternion.copy(camera.quaternion)
    if (far.aspect !== camera.aspect || far.fov !== camera.fov) {
      far.aspect = camera.aspect
      far.fov = camera.fov
      far.updateProjectionMatrix()
    }
    const bake = renderer.shadowMap.needsUpdate
    let integrated = false
    const backdrop = scene.background
    try {
      renderer.shadowMap.needsUpdate = false
      hudson ??= exterior.getObjectByName('Hudson')
      if (hudson?.userData.lowPower || hudson?.userData.tier===2) cache ??= windowCache(hudson)
      else if (cache) {
        cache.dispose()
        cache = null
      }
      if (!cache) updateShore?.()
      const reusable = cache?.prepare(renderer, exterior, camera, size, rect, updateShore)
      // Low and Safe share the same direct room path. Draw the cached
      // panorama only where the opaque room has not already filled depth.
      integrated = reusable && hudson.userData.tier <= 1
      if (!integrated) {
        renderer.setScissor(rect)
        renderer.setScissorTest(true)
        if (reusable) cache.draw(renderer)
        else renderer.render(exterior, far)
      }
    } finally {
      if (!integrated) renderer.setScissorTest(false)
      renderer.shadowMap.needsUpdate = bake
    }
    if (integrated) return cache.drawRoom(renderer, scene, camera, rect)
    // Clear the full depth buffer. Pixels outside the scissor are always
    // covered by the opaque apartment shell or its window trim.
    renderer.clearDepth()
    renderer.autoClear = false
    scene.background = null
    try {
      renderer.render(scene, camera)
    } finally {
      scene.background = backdrop
      renderer.autoClear = true
    }
  }
  renderWindow.releaseSeat = () => cache?.releaseSeat()
  renderWindow.dispose = () => {
    exterior.getObjectByName('Hudson')?.userData.disposeReflection?.()
    cache?.dispose()
    cache = null
  }
  return renderWindow
}
