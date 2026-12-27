import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial, PlaneGeometry, Vector3, Texture, ShaderChunk, SRGBColorSpace, LinearSRGBColorSpace } from 'three'
import { createClock } from '../src/clock.js'
import { bindDisplayClock, sharpenLockScreen } from '../src/displays.js'
import { markEmitter } from '../src/roomEffects.js'
import { panelProjection } from '../src/computer.js'

test('unseen display clocks coalesce changes and refresh on the first visible pass', () => {
  const clock = createClock(), updates = []
  const material = new MeshBasicMaterial()
  const face = bindDisplayClock(material, clock, time => updates.push(time))
  clock.update(Date.parse('2026-06-01T15:01Z'))
  clock.update(Date.parse('2026-06-01T15:02Z'))
  assert.deepEqual(updates, [])
  material.onBeforeRender()
  material.onBeforeRender()
  assert.deepEqual(updates, ['11:02 AM'])
  // New fonts can make a repaint necessary within the same minute.
  face.invalidate()
  assert.equal(updates.length, 1)
  material.onBeforeRender()
  assert.deepEqual(updates, ['11:02 AM', '11:02 AM'])
})

const lockShader = (map, outputColorSpace = SRGBColorSpace) => ({
  fragmentShader: 'void main() {\n#include <map_fragment>\ngl_FragColor = diffuseColor;\n}',
  outputColorSpace,
  uniforms: { map: { value: map } },
})
const biasedSample = /texture2D\s*\(\s*map\s*,\s*vMapUv\s*,\s*-0\.55\s*\)/g
const sample = /\b(?:texture2D|texture|textureLod|textureGrad)\s*\(/g

function assertBiasedMap(shader) {
  assert.equal((shader.fragmentShader.match(biasedSample) ?? []).length, 1)
  assert.equal((shader.fragmentShader.match(sample) ?? []).length, 1, 'still exactly one map sample')
  assert.match(shader.fragmentShader, /#ifdef DECODE_VIDEO_TEXTURE/)
  assert.match(shader.fragmentShader, /sRGBTransferEOTF\( sampledDiffuseColor \)/)
  assert.match(shader.fragmentShader, /diffuseColor \*= sampledDiffuseColor;/)
  assert.ok(!shader.fragmentShader.includes('#include <map_fragment>'), 'only the standard map lookup is specialized')
}

test('lock screen uses a continuous mip bias with the existing texture and shader hook', () => {
  const map = new Texture({ width: 1080, height: 450 })
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const sampler = () => [map.image, map.minFilter, map.magFilter, map.generateMipmaps, map.anisotropy, map.colorSpace, map.version]
  const original = sampler()
  const material = new MeshBasicMaterial({ map })
  let calls = 0
  material.onBeforeCompile = function (shader) {
    assert.equal(this, material)
    calls++
    shader.fragmentShader = '// previous hook\n' + shader.fragmentShader
  }
  material.customProgramCacheKey = () => 'existing-map-hook'
  const originalKey = material.customProgramCacheKey()
  sharpenLockScreen(material)
  const specializedKey = material.customProgramCacheKey()
  assert.notEqual(specializedKey, originalKey)
  assert.ok(specializedKey.includes(originalKey), 'preserve the previous program identity')
  const first = lockShader(map), second = lockShader(map)
  material.onBeforeCompile(first)
  material.onBeforeCompile(second)
  assert.equal(calls, 2)
  assertBiasedMap(first)
  assert.ok(first.fragmentShader.startsWith('// previous hook'))
  // Apart from the bias, the complete Three map chunk is unchanged.
  assert.ok(first.fragmentShader.includes(ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.55 )')))
  assert.deepEqual(first, second, 'camera movement must not change the shader or its uniforms')
  assert.deepEqual(Object.keys(first.uniforms), ['map'])
  assert.equal(first.uniforms.map.value, map)
  assert.equal(material.map, map)
  assert.deepEqual(sampler(), original, 'do not resize, re-upload, or change texture filtering')
  assert.equal(material.customProgramCacheKey(), specializedKey)
})

test('mip bias composes with emitter masking for both direct and linear room rendering', () => {
  const map = new Texture({ width: 1080, height: 450 })
  const material = new MeshBasicMaterial({ map })
  sharpenLockScreen(material)
  const sharpenedKey = material.customProgramCacheKey()
  markEmitter(material)
  assert.equal(material.toneMapped, false)
  assert.notEqual(material.customProgramCacheKey(), sharpenedKey)
  assert.ok(material.customProgramCacheKey().includes(sharpenedKey))
  const direct = lockShader(map), linear = lockShader(map, LinearSRGBColorSpace)
  material.onBeforeCompile(direct)
  material.onBeforeCompile(linear)
  assertBiasedMap(direct)
  assertBiasedMap(linear)
  assert.doesNotMatch(direct.fragmentShader, /gl_FragColor\.a/)
  assert.equal((linear.fragmentShader.match(/gl_FragColor\.a\s*=\s*0\.;/g) ?? []).length, 1)
  assert.deepEqual(Object.keys(direct.uniforms), ['map'])
  assert.deepEqual(linear.uniforms, direct.uniforms)
})

test('the moving eye reuses screen projection buffers without changing curved edge alignment', () => {
  const screen = new PlaneGeometry(.898, .374, 48)
  const p = screen.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 1.8 * (1 - Math.cos(p.getX(i) / 1.8)))
  const eye = new Vector3(0, .115, .78)
  const cache = panelProjection(screen, eye)
  const { x, y, matrix, edge, mask } = cache
  eye.set(.12, .15, .84)
  const first = panelProjection(screen, eye)
  const changed = panelProjection(screen, eye, cache)
  assert.notEqual(mask, changed.mask)
  assert.equal(changed.mask, first.mask)
  assert.deepEqual(changed.matrix, first.matrix)
  assert.equal(changed.edge, edge)
  assert.equal(changed.x, x)
  assert.equal(changed.y, y)
  assert.equal(changed.matrix, matrix)
})

test('Safe Mode uses a shorter mask with the original desktop and hit-test transform',()=>{
  const screen = new PlaneGeometry(.898,.374,48)
  const p = screen.attributes.position
  for (let i=0;i<p.count;i++) {
    const a = p.getX(i)/1.8
    p.setXYZ(i,1.8*Math.sin(a),p.getY(i),1.8*(1-Math.cos(a)))
  }
  for (const x of [-.19,0,.19]) {
    const eye = new Vector3(x,.115,.78)
    const full = panelProjection(screen,eye)
    const mobile = panelProjection(screen,eye,undefined,true)
    assert.deepEqual(mobile.matrix,full.matrix)
    assert.equal(mobile.edge.length,26)
    for (const row of [0,49]) for (let j=row;j<row+48;j+=4) {
      const {x,y}=mobile
      for (let k=j+1;k<j+4;k++) {
        const t=(x[k]-x[j])/(x[j+4]-x[j])
        const error=Math.abs(y[k]-y[j]-t*(y[j+4]-y[j]))
        assert.ok(error/Math.abs(full.matrix.elements[5])<.5)
      }
    }
    assert.equal(panelProjection(screen,eye,mobile).mask,full.mask)
  }
})

test('cached mask coordinates match independent rim projections after each turn and quality change', () => {
  const screen = new PlaneGeometry(.898, .374, 48)
  const p = screen.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 1.8 * (1 - Math.cos(p.getX(i) / 1.8)))
  // The bottom edge may differ. Reuse labels only on matching columns.
  p.setXYZ(49 + 40, .28, -.18, .036)
  let cache
  for (const compact of [false, true, false]) for (const yaw of [-1, 0, .45, 1.1]) {
    const eye = new Vector3(.19 * Math.sin(yaw), .115, .88 - .19 * Math.cos(yaw))
    cache = panelProjection(screen, eye, cache, compact)
    const { x, y } = cache
    const left = Math.min(...x), top = Math.max(...y)
    const w = Math.max(...x) - left, h = top - Math.min(...y)
    const edge = []
    for (let i = 0; i < p.count; i++) {
      if (compact && i % 49 % 4) continue
      edge.push((((x[i] - left) / w) * 100).toFixed(4) + '% ' + (((top - y[i]) / h) * 100).toFixed(4) + '%')
    }
    assert.equal(cache.mask, 'polygon(' + edge.join(',') + ')')
  }
})
