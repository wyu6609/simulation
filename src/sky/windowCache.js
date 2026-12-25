import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// The nearest outdoor structures are over 100 m away. Reproject a padded
// view for small head turns, never the room or window frames. The maximum
// 14 cm between captures limits translation error to about one phone pixel.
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
  function project(camera) {
    // A camera ray has no translation. Keep the perspective divide until
    // after interpolation to preserve straight lines during rotation.
    mapping.multiplyMatrices(source.projectionMatrix,rotation.extractRotation(source.matrixWorldInverse))
      .multiply(rotation.extractRotation(camera.matrixWorld))
      .multiply(camera.projectionMatrixInverse)
    for (let i=0; i<4; i++) {
      corner.set(i & 1 ? 1 : -1,i & 2 ? 1 : -1,1,1).applyMatrix4(mapping)
      if (Math.max(Math.abs(corner.x),Math.abs(corner.y)) >= corner.w*.99) return false
    }
    return true
  }
  function prepare(renderer, exterior, camera, size, rect) {
    const { skyTime:now, tier } = hudson.userData
    const native = tier === 2, minimal = tier === 0
    const turn = hasEye ? Math.abs(previous.dot(camera.quaternion)) : 1
    hasEye = true
    previous.copy(camera.quaternion)
    // For a fast swipe or a sliver of glass, a direct scissored pass is
    // cheaper than constantly refreshing a larger offscreen target.
    if (turn < (native ? .99991 : .99985) || rect.z*rect.w < size.x*size.y*(native ? .48 : .28)) {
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
    const drift = native ? .1 : .14
    // If capture itself took 50-85 ms on a struggling phone, allow one
    // inexpensive frame to recover before refreshing the expensive view.
    const age = now-stamp
    const fresh = age < 1/hz-.0001 || (!reused && age <= .085)
    if (previousTier===tier && age>=0 && fresh &&
        target.width===w && target.height===h &&
        source.position.distanceToSquared(camera.position) < drift*drift && project(camera)) {
      let valid = true
      for (let i=0; i<batches.length; i++) if (!included[i] && batches[i].visible) valid = false
      if (valid) {
        reused = true
        return true
      }
    }
    hudson.userData.prepareOutdoor?.(w,h)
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
      target.setSize(w,h)
      renderer.setRenderTarget(target)
      renderer.render(exterior,source)
      for (let i=0; i<batches.length; i++) included[i] = batches[i].visible
      reused = false
      previousTier = tier
      stamp = now
    } finally {
      if (mask) mask.visible = masked
      renderer.setRenderTarget(prior)
    }
    return project(camera)
  }
  function dispose() {
    target.dispose()
    frame.material.dispose()
  }
  return { prepare, draw:renderer=>frame.render(renderer), dispose }
}
