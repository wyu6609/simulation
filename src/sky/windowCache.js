import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { waterfrontVisible } from '../visibility.js'
import { deskChair, seatedEyeOffset } from '../navigation.js'
import { deskWindowRight, windowBounds } from './windowBounds.js'
import { behindSeatedDesk } from './deskDepth.js'

// The nearest outdoor structures are over 100 m away. Reproject a padded
// view for small head turns, never the room or window frames. Limit drift
// to 19 cm (up to 28 cm on small constrained buffers) to keep parallax
// within roughly one or two rendered phone pixels.
// Refresh distant water, boats and pedestrians at 8, 12 or 20 Hz.
export function windowCache(hudson) {
  const target = new THREE.WebGLRenderTarget(1,1)
  target.texture.colorSpace = THREE.SRGBColorSpace
  const source = new THREE.PerspectiveCamera(58,1,6,16000)
  // A separate, lazily allocated wide capture keeps the original crop
  // sharp at rest and never reallocates either texture during swipes.
  let panoramaTarget
  const panorama = new THREE.PerspectiveCamera(58,1,6,16000)
  const tile = new THREE.PerspectiveCamera(58,1,6,16000)
  const hiddenPanorama = []
  let panoramaStamp = -Infinity, panoramaTier, lastSweep = -Infinity, nextTile = 0
  let pauseBetweenTiles = false
  const mapping = new THREE.Matrix4()
  const rotation = new THREE.Matrix4()
  const corner = new THREE.Vector4()
  const previous = new THREE.Quaternion(), delta = new THREE.Quaternion()
  const uvProjection = new THREE.Matrix4()
  const mask = hudson.getObjectByName('Desk depth mask')
  let maskedCrop = false
  const behindPanel = box => mask.userData.covers(source.position,box,false)
  const behindWidePanel = box => mask.userData.covers(panorama.position,box,true)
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
        gl_Position = vec4(position.xy,1.,1.);
        projected = (mapping * vec4(position.xy,1.,1.)).xyw;
      }`,
    fragmentShader: `
      uniform sampler2D image;
      varying vec3 projected;
      void main() {
        vec2 uv = .5+.5*projected.xy/projected.z;
        // A conservative screen rectangle can extend past the actual
        // opening at grazing angles. Never smear a clamped edge over it.
        if (projected.z <= 0. || any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) discard;
        gl_FragColor = texture2D(image,uv);
        #include <colorspace_fragment>
      }`,
  }))
  let priorTime, stamp = -Infinity, previousTier, hasEye = false, reused = false
  function mapRays(camera, eye, projection) {
    // A camera ray has no translation. Keep the perspective divide until
    // after interpolation to preserve straight lines during rotation.
    mapping.multiplyMatrices(projection,rotation.extractRotation(eye.matrixWorldInverse))
      .multiply(rotation.extractRotation(camera.matrixWorld))
      .multiply(camera.projectionMatrixInverse)
  }
  function project(camera, size, rect) {
    mapRays(camera,source,uvProjection)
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
  function cropCapture(rect,size,native,width,height,swipe) {
    // Preserve the padded camera and texture allocation. Scissor off
    // hidden walls in addition to the final blit, keeping the camera's
    // overscan and a small guard on each side for the next step.
    const w = target.viewport.z, h = target.viewport.w
    const sx = native ? 1 : width*source.zoom/size.x
    const sy = native ? 1 : height*source.zoom/size.y
    const x = Math.max(0,Math.floor(rect.x*sx+(swipe<0 ? .058 : -.04)*width-2))
    const y = Math.max(0,Math.floor(rect.y*sy-.04*height-2))
    const right = Math.max(0,Math.floor((size.x-rect.x-rect.z)*sx+(swipe>0 ? .058 : -.04)*width-2))
    const top = Math.max(0,Math.floor((size.y-rect.y-rect.w)*sy-.04*height-2))
    target.scissor.set(target.viewport.x+x,target.viewport.y+y,w-x-right,h-y-top)
    target.scissorTest = !!(target.viewport.x || target.viewport.y || x || y || right || top)
  }
  // At the desk the eye travels on a 19.5 cm circle. A single fixed
  // off-axis frustum covers every ray through the lounge glass,
  // from every position on that circle, independent of yaw, pitch or FOV.
  // Capture the widest possible pane direction at the closest seat Z.
  function preparePanorama(renderer, exterior, camera, size, now, tier) {
    const pressure = hudson.userData.constrained
    // A severely reduced viewport cannot use the original wide capture's
    // texel density. Keep the same optical coverage with fewer pixels.
    // Hysteresis prevents reallocating near the adaptive-scale boundary.
    const compact = pressure && size.x*size.y < (panoramaTarget?.width===512 ? 180000 : 145000)
    const width = compact ? 512 : tier===0 ? 768 : pressure ? 768 : 1024
    const height = compact ? (tier===0 ? 128 : 160) : tier===0 ? (pressure ? 192 : 256) : pressure ? 240 : 320
    const rebuild = !panoramaTarget || panoramaTier!==tier || panoramaTarget.width!==width || panoramaTarget.height!==height || now<panoramaStamp ||
      panoramaStamp===-Infinity || Math.abs(camera.position.y-panorama.position.y)>.001
    // Initial coverage must be complete. Subsequent refreshes update one
    // half at a time so a wide draw cannot monopolize a slow phone frame.
    // Leave a room-only frame between the two expensive halves on slow
    // devices. A resumed swipe or an invalid image needs no such pause.
    const pause = pauseBetweenTiles && now-panoramaStamp < .1
    pauseBetweenTiles = false
    if (rebuild || (nextTile && !pause) || now-panoramaStamp>=(pressure ? .95 : tier===0 ? .65 : .45)-.0001) {
      const index = rebuild ? -1 : nextTile
      panoramaStamp = -Infinity
      if (!panoramaTarget) {
        panoramaTarget = new THREE.WebGLRenderTarget(width,height)
        panoramaTarget.texture.colorSpace = THREE.SRGBColorSpace
      } else if (panoramaTarget.width!==width || panoramaTarget.height!==height) panoramaTarget.setSize(width,height)
      const { near, far } = panorama
      const scale = near/(deskChair.z-seatedEyeOffset)*1.025
      const { left, bottom, top } = windowBounds
      const y = rebuild ? camera.position.y : panorama.position.y
      panorama.position.set(deskChair.x,y,deskChair.z)
      panorama.projectionMatrix.makePerspective(
        (left-deskChair.x-seatedEyeOffset)*scale, (deskWindowRight-deskChair.x+seatedEyeOffset)*scale,
        (top-y+.03)*scale, (bottom-y-.03)*scale, near,far)
      panorama.projectionMatrixInverse.copy(panorama.projectionMatrix).invert()
      panorama.updateMatrixWorld()
      let captureEye = panorama
      const tileWidth = index<0 ? width : width/2
      const x = index<0 ? 0 : index*tileWidth
      if (index>=0) {
        tile.position.copy(panorama.position)
        tile.projectionMatrix.makeScale(2,1,1).setPosition(1-2*index,0,0).multiply(panorama.projectionMatrix)
        tile.projectionMatrixInverse.copy(tile.projectionMatrix).invert()
        tile.updateMatrixWorld()
        captureEye = tile
      }
      panoramaTarget.viewport.set(x,0,tileWidth,height)
      panoramaTarget.scissor.copy(panoramaTarget.viewport)
      panoramaTarget.scissorTest = index>=0
      margin.setFromProjectionMatrix(mapping.multiplyMatrices(captureEye.projectionMatrix,captureEye.matrixWorldInverse))
      const prior = renderer.getRenderTarget(), masked = mask?.visible
      const occlude = masked && mask.userData.capture && y>=1.22 && y<=1.30
      try {
        if (occlude) mask.userData.capture(true)
        else if (mask) mask.visible = false
        // Cull only batches hidden from every seat angle. The depth
        // mask rejects covered pixels in the remaining partial batches.
        for (const batch of batches) {
          const box = batch.userData.shoreBounds ?? batch.boundingBox
          const visible = !box || (margin.intersectsBox(box) && !(occlude && behindSeatedDesk(panorama.position,box)))
          if (visible!==batch.visible) {
            (visible ? restored : hiddenPanorama).push(batch)
            batch.visible = visible
          }
        }
        hudson.userData.prepareOutdoor?.(tileWidth,height,occlude ? behindWidePanel : undefined)
        renderer.setRenderTarget(panoramaTarget)
        renderer.render(exterior,captureEye)
        panoramaTier = tier
        panoramaStamp = now
        nextTile = index===0 ? 1 : 0
        pauseBetweenTiles = index===0 && (tier===0 || pressure)
      } finally {
        while (restored.length) restored.pop().visible = false
        while (hiddenPanorama.length) hiddenPanorama.pop().visible = true
        if (occlude) mask.userData.restore()
        if (mask) mask.visible = masked
        renderer.setRenderTarget(prior)
        panoramaTarget.viewport.set(0,0,width,height)
        panoramaTarget.scissor.copy(panoramaTarget.viewport)
        panoramaTarget.scissorTest = false
      }
    }
    frame.material.uniforms.image.value = panoramaTarget.texture
    mapRays(camera,panorama,panorama.projectionMatrix)
    return true
  }
  function prepare(renderer, exterior, camera, size, rect, updateShore) {
    const { skyTime:now, tier } = hudson.userData
    const native = tier === 2, minimal = tier === 0
    const alignment = hasEye ? previous.dot(camera.quaternion) : 1
    const turn = Math.abs(alignment)
    // Account for equivalent quaternions with opposite signs at a yaw wrap.
    const yaw = minimal && hasEye ? delta.copy(previous).invert().multiply(camera.quaternion).y * Math.sign(alignment) : 0
    const elapsed = now-priorTime
    priorTime = now
    hasEye = true
    previous.copy(camera.quaternion)
    const seated = hudson.userData.seatedWindow && tier<=1 &&
      Math.abs(Math.hypot(camera.position.x-deskChair.x,camera.position.z-deskChair.z)-seatedEyeOffset)<.001
    if (seated) {
      // On a phone the first wide capture also uploads the far shore and
      // binds its materials. Use it for the loading frame so the first
      // finger movement never has to do all that work. A stationary eye
      // returns to the detailed crop at the usual settling time.
      if (hudson.userData.startingAtDesk) lastSweep = now
      // Activate on a genuine swipe, not a tiny settled head movement.
      // Keep it through reversals and short pauses, then return to the
      // sharp cropped view without changing room/monitor responsiveness.
      if (elapsed>0 && turn < Math.cos(Math.min(.3,Math.max(.025,.55*elapsed))/2)) lastSweep = now
      if (now-lastSweep<(hudson.userData.constrained ? .7 : .35) && now>=lastSweep) return preparePanorama(renderer,exterior,camera,size,now,tier)
    } else releaseSeat()
    // Crop reuse depends on the exact narrow-eye visibility mask.
    updateShore?.()
    frame.material.uniforms.image.value = target.texture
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
    const width = Math.round(size.x*scale)+2*pad, height = Math.round(size.y*scale)+2*pad
    // Portrait turns quickly exhaust the narrow horizontal guard.
    // In landscape, rotating a wide lens also shifts corners vertically.
    // Reserve spare texels once, under the same 200k ceiling, to avoid
    // resizes when swipes start and stop. Keep the old viewport at rest.
    const spare = minimal ? Math.max(0,200000/(width*height)-1) : 0
    const guard = camera.aspect<1 ? Math.min(.37,spare) : Math.min(.26,Math.sqrt(1+spare)-1)
    const lead = Math.floor(width*guard/2)
    const vertical = camera.aspect<1 ? 0 : Math.floor(height*guard/2)
    const w = width + 2*lead, h = height + 2*vertical
    // At the Safe Mode desk the skyline is behind two monitors. Keep the
    // room at input rate and only refresh distant traffic four times a
    // second. The coverage and parallax checks below still win on a turn.
    const hz = native ? 20 : minimal ? (hudson.userData.atDesk ? 4 : 8) : 12
    // If capture itself took 50-85 ms on a struggling phone, allow one
    // inexpensive frame to recover before refreshing the expensive view.
    const age = now-stamp
    const fresh = age < 1/hz-.0001 || (!reused && age <= .0851)
    // At 2.15 m/s one slow (50-85 ms) frame can traverse the entire
    // normal tolerance. Allow one walking step, never a teleport.
    const limit = minimal && hudson.userData.constrained ? Math.min(.28, Math.max(.19, 170/Math.max(size.x,size.y))) : .19
    const drift = Math.max(native ? .1 : .14, Math.min(limit,2.2*age+.003))
    const distanceSq = camera.position.distanceToSquared(source.position)
    if (previousTier===tier && age>=0 && fresh &&
        target.width===w && target.height===h &&
        (!maskedCrop || (seated && distanceSq < .006**2)) &&
        distanceSq < drift*drift && project(camera,size,rect)) {
      let valid = true
      for (let i=0; i<batches.length; i++) if (!included[i] && batches[i].visible) { valid = false; break }
      if (valid) {
        reused = true
        return true
      }
    }
    // The delta quaternion stores the sine of the half-angle. Lead
    // sustained swipes above ~0.5 rad/s, skipping single-frame jumps.
    const sweeping = lead>0 && elapsed>0 && turn>.98 && Math.abs(yaw)>.25*elapsed
    // Lead roughly 105 ms at the measured angular velocity. Narrow
    // screens need more horizontal margin, wide lenses need height too.
    const guardSize = sweeping ? Math.abs(yaw)*.21/elapsed : 0
    const fore = Math.min(lead,Math.ceil(width*guardSize*(camera.aspect<1 ? 1.15 : 1)))
    const up = Math.min(vertical,Math.ceil(height*guardSize*.7))
    const captureWidth = width+2*fore, captureHeight = height+2*up
    stamp = -Infinity
    if (target.width!==w || target.height!==h) target.setSize(w,h)
    target.viewport.set(lead-fore,vertical-up,captureWidth,captureHeight)
    // As the eye approaches the glass, the sill exposes successive strips
    // of the plaza. Anticipate at most 14 cm of travel within this frame's
    // overscan. A reversal still invalidates missing batches as usual.
    const moving = previousTier===tier && age>0 && age<.15 && distanceSq>.01**2 && distanceSq<.3**2
    if (moving) forecast.copy(camera.position).sub(source.position)
      .multiplyScalar(Math.min(.14 / Math.sqrt(distanceSq), 1 / (age * hz))).add(camera.position)
    source.position.copy(camera.position)
    source.quaternion.copy(camera.quaternion)
    source.fov = camera.fov
    source.zoom = native ? size.y/h : 1/1.18
    // Trim the trailing margin on moderate pans. Faster turns can
    // expose either corner, so keep both sides padded there.
    cropCapture(rect,size,native,width,height,sweeping && guardSize<.14 ? yaw : 0)
    const viewport = target.viewport
    // Match the frustum to the scissor so geometry beyond the pane
    // gets culled. Three expects top-left offsets, WebGL bottom-left.
    if (minimal) viewport.copy(target.scissor)
    // Small turns pivot at a fixed eye. Leave the crop unmasked once
    // the chair swivels, so it can still be reused across longer moves.
    maskedCrop = !!(mask?.visible && mask.userData.capture && seated &&
      Math.abs(camera.position.x-deskChair.x)<.001 && camera.position.z<deskChair.z &&
      camera.position.y>=1.22 && camera.position.y<=1.30 && Math.min(width,height)>=120)
    hudson.userData.prepareOutdoor?.(viewport.z,viewport.w,maskedCrop ? behindPanel : undefined)
    if (minimal) {
      const k = width / (camera.aspect*height)
      const dx = viewport.x-lead + (yaw>0 ? -fore : fore)
      source.setViewOffset(width,k*height,dx,(height+vertical-viewport.y-viewport.w)*k,viewport.z,viewport.w*k)
    } else {
      source.aspect = native ? camera.aspect*w/size.x*source.zoom : camera.aspect
      source.clearViewOffset()
    }
    // Remap the cropped viewport back to the full reusable texture.
    uvProjection.makeScale(viewport.z/w,viewport.w/h,1)
      .setPosition((2*viewport.x+viewport.z-w)/w,(2*viewport.y+viewport.w-h)/h,0)
      .multiply(source.projectionMatrix)
    source.updateMatrixWorld()
    const prior = renderer.getRenderTarget()
    const masked = mask?.visible
    try {
      if (maskedCrop) mask.userData.capture(false)
      else if (mask) mask.visible = false
      renderer.setRenderTarget(target)
      if (moving || sweeping) {
        if (!moving) forecast.copy(camera.position)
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
      if (maskedCrop) mask.userData.restore()
      if (mask) mask.visible = masked
      renderer.setRenderTarget(prior)
    }
    return project(camera,size,rect)
  }
  // On the direct Safe Mode path, the reprojected frame is the last
  // opaque surface in the room. Its far-plane depth lets early Z reject
  // samples behind furniture and screens, before drawing glass and rain.
  // This clip-space triangle has no world-space bounds.
  const pane = frame._mesh
  pane.name = 'Cached waterfront'
  pane.matrixAutoUpdate = pane.frustumCulled = false
  pane.renderOrder = 100
  pane.onBeforeRender = renderer => { if (pane.parent) renderer.setScissorTest(true) }
  pane.onAfterRender = renderer => { if (pane.parent) renderer.setScissorTest(false) }
  function drawRoom(renderer, scene, camera, rect) {
    if (!pane.parent) scene.add(pane)
    renderer.setScissor(rect)
    pane.material.depthTest = pane.visible = true
    try {
      renderer.render(scene,camera)
    } finally {
      // Never expose this eye's capture in either bathroom reflection.
      pane.visible = false
      renderer.setScissorTest(false)
    }
  }
  function draw(renderer) {
    if (pane.parent) {
      pane.removeFromParent()
      pane.material.depthTest = false
      pane.visible = true
    }
    frame.render(renderer)
  }
  function releaseSeat() {
    lastSweep = panoramaStamp = -Infinity
    nextTile = 0
    pauseBetweenTiles = false
    if (panoramaTarget) {
      frame.material.uniforms.image.value = target.texture
      panoramaTarget.dispose()
      panoramaTarget = null
    }
  }
  function dispose() {
    pane.removeFromParent()
    releaseSeat()
    target.dispose()
    frame.material.dispose()
  }
  return { prepare, draw, drawRoom, releaseSeat, dispose }
}
