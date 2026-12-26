import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial, NoColorSpace, ShaderLib, SRGBColorSpace, WebGLRenderTarget } from 'three'
import { useDisplayMirrors, mirrorOutput } from '../src/mirrorOutput.js'

test('only direct sRGB touch Safe Mode shares the screen shaders', () => {
  const renderer = {outputColorSpace:SRGBColorSpace}
  assert.equal(useDisplayMirrors(true,0,renderer),true)
  assert.equal(useDisplayMirrors(false,0,renderer),false)
  for (const tier of [1,2,3]) assert.equal(useDisplayMirrors(true,tier,renderer),false)
  assert.equal(useDisplayMirrors(true,0,{}),false)
})

test('switching quality changes mirror storage once and restores linear sampling and ACES', () => {
  const target = new WebGLRenderTarget(16,16)
  const material = new MeshBasicMaterial({map:target.texture})
  const original = material.onBeforeCompile
  let releases = 0
  target.addEventListener('dispose',()=>releases++)
  mirrorOutput(target,material,false)
  assert.equal(releases,0)
  mirrorOutput(target,material,true)
  const version = material.version
  mirrorOutput(target,material,true)
  assert.equal(material.version,version)
  assert.equal(releases,1)
  assert.equal(target.isXRRenderTarget,true)
  assert.equal(target.texture.colorSpace,SRGBColorSpace)
  assert.equal(material.toneMapped,false)
  const shader = {fragmentShader:ShaderLib.basic.fragmentShader}
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader,/sRGBTransferEOTF\(texture2D\(map, vMapUv\)\)/)
  assert.doesNotMatch(shader.fragmentShader,/#include <map_fragment>/)
  mirrorOutput(target,material,false)
  assert.equal(releases,2)
  assert.equal(target.isXRRenderTarget,false)
  assert.equal(target.texture.colorSpace,NoColorSpace)
  assert.equal(material.toneMapped,true)
  assert.equal(material.onBeforeCompile,original)
  assert.equal(material.map,target.texture)
  material.dispose()
  target.dispose()
})
