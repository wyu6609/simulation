import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { waterfrontVisible } from '../visibility.js'

// The nearest outdoor structures are over 100 m away. Reproject a padded
// view for small head turns, never the room or window frames. The maximum
// 19 cm between captures limits parallax to roughly one or two phone pixels.
// Refresh distant water, boats and pedestrians at 8, 12 or 20 Hz.
export function windowCache(hudson) {
  const target = new THREE.WebGLRenderTarget(1,1)
  target.texture.colorSpace = THREE.SRGBColorSpace
  const source = new THREE.PerspectiveCamera(58,1,6,16000)
  const mapping = new THREE.Matrix4()
  const rotation = new THREE.Matrix4()
  const corner = new THREE.Vector4()
  const previous = new THREE.Quaternion()
  const mask = hudson.getObjectByName('Desk depth mask')
  // A batch excluded by the apartment's tighter frustum can enter the
  // padded region during a turn. Never reuse a capture missing that batch.
  const batches = []
  for (const block of hudson.userData.buildings || []) {
    batches.push(block)
    for (const part of block.children) if (part.userData.shoreBounds) batches.push(part)
  }
  const forecast = new THREE.Vector3()
  const margin = new THREE.Frustum()
  const restored = []
  const included = new Uint8Array(batches.length)
  const frame = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { mapping:{value:mapping}, image:{value:target.texture} },
    depthTest:false, depthWrite:false, toneMapped:false,
    vertexShader: `
      uniform mat4 mapping;
      varying vec3 projected;
      void main() {
        gl_Position = vec4(position.xy,0.,1.);
        projected = (mapping * vec4(position.xy,1.,1.)).xyw;
      }`,
    fragmentShader: `
      uniform sampler2D image;
      varying vec3 projected;
      void main() {
        gl_FragColor = texture2D(image,.5+.5*projected.xy/projected.z);
        #include <colorspace_fragment>
      }`,
  }))
  let stamp = -Infinity, previousTier, hasEye = false, reused = false
  function project(camera, size, rect) {
    // A camera ray has no translation. Keep the perspective divide until
    // after interpolation to preserve straight lines during rotation.
    mapping.multiplyMatrices(source.projectionMatrix,rotation.extractRotation(source.matrixWorldInverse))
      .multiply(rotation.extractRotation(camera.matrixWorld))
      .multiply(camera.projectionMatrixInverse)
    // Only these four rays bound the blit. Leave a texel inside each
    // captured edge for bilinear filtering, including after a fast pan.
    const crop = target.scissor
    for (let i=0; i<4; i++) {
      const x = rect.x + (i & 1 ? rect.z : 0)
      const y = rect.y + (i & 2 ? rect.w : 0)
      corner.set(2*x/size.x-1,2*y/size.y-1,1,1).applyMatrix4(mapping)
      if (corner.w<=0) return false
      const u = (.5+.5*corner.x/corner.w)*target.width
      const v = (.5+.5*corner.y/corner.w)*target.height
      if (u<crop.x+1 || u>crop.x+crop.z-1 || v<crop.y+1 || v>crop.y+crop.w-1) return false
    }
    return true
  }
  function cropCapture(rect,size,native) {
    // Preserve the padded camera and texture allocation. Scissor off
    // hidden walls in addition to the final blit, keeping the camera's
    // overscan and a small guard on each side for the next step.
    const w = target.width, h = target.height
    const sx = native ? 1 : w*source.zoom/size.x
    const sy = native ? 1 : h*source.zoom/size.y
    const x = Math.max(0,Math.floor(rect.x*sx-.04*w-2))
    const y = Math.max(0,Math.floor(rect.y*sy-.04*h-2))
    const right = Math.max(0,Math.floor((size.x-rect.x-rect.z)*sx-.04*w-2))
    const top = Math.max(0,Math.floor((size.y-rect.y-rect.w)*sy-.04*h-2))
    target.scissor.set(x,y,w-x-right,h-y-top)
    target.scissorTest = !!(x || y || right || top)
  }
  function prepare(renderer, exterior, camera, size, rect) {
    const { skyTime:now, tier } = hudson.userData
    const native = tier === 2, minimal = tier === 0
    const turn = hasEye ? Math.abs(previous.dot(camera.quaternion)) : 1
    hasEye = true
    previous.copy(camera.quaternion)
    // Only Medium can switch paths without linking another set of
    // landscape shaders. On phones, refresh the crop when the projected
    // corners leave it, even for a fast swipe or a sliver of glass.
    if (native && (turn < .99984 || rect.z*rect.w < size.x*size.y*.22)) {
      stamp = -Infinity
      hudson.userData.prepareOutdoor?.()
      return false
    }
    // Medium adds an integer margin instead of stretching the image.
    // A stationary camera maps every display pixel to a texel centre.
    const pad = native ? Math.ceil(.035*size.y) : 0
    const scale = native ? 1 : Math.min(minimal ? .72 : .87,Math.sqrt((minimal ? 200000 : 420000)/(size.x*size.y)))
    const w = Math.round(size.x*scale)+2*pad, h = Math.round(size.y*scale)+2*pad
    const hz = native ? 20 : minimal ? 8 : 12
    // If capture itself took 50-85 ms on a struggling phone, allow one
    // inexpensive frame to recover before refreshing the expensive view.
    const age = now-stamp
    const fresh = age < 1/hz-.0001 || (!reused && age <= .0851)
    // At 2.15 m/s one slow (50-85 ms) frame can traverse the entire
    // normal tolerance. Allow one walking step, never a teleport.
    const drift = Math.max(native ? .1 : .14, Math.min(.19,2.2*age+.003))
    if (previousTier===tier && age>=0 && fresh &&
        target.width===w && target.height===h &&
        source.position.distanceToSquared(camera.position) < drift*drift && project(camera,size,rect)) {
      let valid = true
      for (let i=0; i<batches.length; i++) if (!included[i] && batches[i].visible) { valid = false; break }
      if (valid) {
        reused = true
        return true
      }
    }
    hudson.userData.prepareOutdoor?.(w,h)
    // As the eye approaches the glass, the sill exposes successive strips
    // of the plaza. Anticipate at most 14 cm of travel within this frame's
    // overscan. A reversal still invalidates missing batches as usual.
    const distanceSq = camera.position.distanceToSquared(source.position)
    const moving = previousTier===tier && age>0 && age<.15 && distanceSq>.01**2 && distanceSq<.3**2
    if (moving) forecast.copy(camera.position).sub(source.position)
      .multiplyScalar(Math.min(.14 / Math.sqrt(distanceSq), 1 / (age * hz))).add(camera.position)
    source.position.copy(camera.position)
    source.quaternion.copy(camera.quaternion)
    source.fov = camera.fov
    source.zoom = native ? size.y/h : 1/1.18
    source.aspect = native ? camera.aspect*w/size.x*source.zoom : camera.aspect
    source.updateProjectionMatrix()
    source.updateMatrixWorld()
    const prior = renderer.getRenderTarget()
    const masked = mask?.visible
    stamp = -Infinity
    try {
      // The desk silhouette must never be baked into a moving background.
      if (mask) mask.visible = false
      if (target.width!==w || target.height!==h) target.setSize(w,h)
      cropCapture(rect,size,native)
      renderer.setRenderTarget(target)
      if (moving) {
        margin.setFromProjectionMatrix(mapping.multiplyMatrices(source.projectionMatrix,source.matrixWorldInverse))
        for (const batch of batches) {
          const box = batch.userData.shoreBounds ?? batch.boundingBox
          if (!batch.visible && box && waterfrontVisible(forecast,box,margin)) {
            batch.visible = true
            restored.push(batch)
          }
        }
      }
      renderer.render(exterior,source)
      for (let i=0; i<batches.length; i++) included[i] = batches[i].visible
      reused = false
      previousTier = tier
      stamp = now
    } finally {
      while (restored.length) restored.pop().visible = false
      if (mask) mask.visible = masked
      renderer.setRenderTarget(prior)
    }
    return project(camera,size,rect)
  }
  function dispose() {
    target.dispose()
    frame.material.dispose()
  }
  return { prepare, draw:renderer=>frame.render(renderer), dispose }
}
