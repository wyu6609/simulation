import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { read, KHR_SUPERCOMPRESSION_ZSTD } from 'three/addons/libs/ktx-parse.module.js'
import { mirrorBudget } from '../src/renderTiers.js'
import { levels, crowdQuality, presets } from '../src/quality.js'
import { createPromenadeCrowd } from '../src/sky/promenadeCrowd.js'
import { markEmitter } from '../src/roomEffects.js'
import { indexRigid } from '../src/garage/parkingDetail.js'

test('tiers spend progressively more on shadows, crowds and full-screen passes', () => {
  const values = levels.map(key=>presets[key])
  assert.deepEqual(values.map(p=>p.shadow),[0,512,1024,2048])
  assert.ok(values.every((p,i)=>!i || p.crowd>values[i-1].crowd))
  assert.ok(!values[0].post && !presets.low.post && presets.medium.post && presets.high.ao && presets.high.smaa)
})

test('only the linear effects buffer receives the emitter alpha mask', () => {
  const screen = new THREE.MeshBasicMaterial()
  markEmitter(screen)
  const fragmentShader = 'void main() { gl_FragColor = vec4(1.); }'
  for (const outputColorSpace of [THREE.SRGBColorSpace, THREE.LinearSRGBColorSpace, THREE.SRGBColorSpace]) {
    const shader = { outputColorSpace, fragmentShader }
    screen.onBeforeCompile(shader)
    if (outputColorSpace === THREE.LinearSRGBColorSpace) assert.match(shader.fragmentShader, /gl_FragColor\.a = 0\.;/)
    else assert.equal(shader.fragmentShader, fragmentShader)
  }
})

test('crowd presets retain complete families and restore every original instance', () => {
  const meshes = []
  const crowd = createPromenadeCrowd({},-120.4,meshes)
  const full = meshes.map(m=>m.geometry.instanceCount)
  const resize = crowdQuality(crowd)
  for (const {crowd:factor} of [{crowd:.10},...Object.values(presets)]) {
    resize(factor)
    meshes.forEach(({geometry:g},i)=>{
      const {path,style} = g.attributes
      const target = Math.ceil(full[i]*factor)
      assert.ok(g.instanceCount>=target && g.instanceCount<=Math.min(full[i],target+1))
      if (g.instanceCount<full[i]) assert.ok(style.getY(g.instanceCount)>=.8)
      for (let j=0;j<g.instanceCount;j++) {
        if (style.getY(j)>=.8) continue
        if (style.getX(j)>=4) continue // Seated visitors use world positions, walkers share lane progress.
        assert.ok(j>0 && style.getY(j-1)>=.8)
        assert.equal(path.getX(j-1),path.getX(j))
        assert.equal(path.getY(j-1),path.getY(j))
      }
    })
  }
})

test('baked surface maps ship capped, compressed and mipmapped to 1x1', () => {
  for (const key of ['walnut-albedo','walnut-normal','granite-albedo','subway-albedo',
    'subway-normal','shore-atlas','transit-signs','companion-detail','hair-atlas']) {
    const asset = new URL('../src/materials/'+key+'.ktx2',import.meta.url)
    const t = read(readFileSync(asset))
    const size = Math.max(t.pixelWidth,t.pixelHeight)
    assert.ok(size<=2048 && t.pixelWidth>0 && t.pixelHeight>0,key)
    assert.equal(t.supercompressionScheme,KHR_SUPERCOMPRESSION_ZSTD,key)
    assert.equal(t.levels.length,Math.floor(Math.log2(size))+1,key)
    for (const mip of t.levels) assert.ok(mip.levelData.byteLength>0,key)
  }
})

test('parked vehicle indexing preserves sharp edges, UV splits and normalized paint colors', () => {
  const g = new THREE.BoxGeometry(1,1,1,6,6,6).toNonIndexed()
  const n = g.attributes.position.count
  g.setAttribute('color',new THREE.Uint8BufferAttribute(new Uint8Array(n*3),3,true))
  // Give otherwise identical vertices on a shared triangle edge separate finishes.
  g.attributes.uv.setX(1,.5)
  g.attributes.color.setY(2,1)
  const original = g.clone()
  indexRigid(g)
  assert.equal(g.index.count,n)
  assert.ok(g.attributes.position.count<n/2)
  const expanded = g.toNonIndexed()
  for (const [key,a] of Object.entries(original.attributes)) {
    assert.equal(expanded.attributes[key].normalized,a.normalized)
    assert.deepEqual(expanded.attributes[key].array,a.array)
  }
})

test('transient pressure never reallocates mirrors and preserves High',()=>{
  for(let tier=0;tier<levels.length;tier++){
    const normal = mirrorBudget(tier,true)
    const tight = mirrorBudget(tier,true,true)
    assert.equal(tight.vanity,normal.vanity)
    assert.equal(tight.cabinet,normal.cabinet)
    if(tier===3) assert.equal(tight,normal)
    else assert.ok(tight.moving>normal.moving || tight.idle>normal.idle)
  }
})
