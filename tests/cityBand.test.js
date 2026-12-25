import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { cityBand } from '../src/atmosphere.js'

test('the skyline keeps its original angular scale and waterline after trimming transparent rows', () => {
  const images = ['distant', 'manhattan', 'waterfront']
  for (const [layer, name] of images.entries()) {
    const png = readFileSync(new URL('../src/sky/' + name + '.png', import.meta.url))
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20)
    const map = new THREE.Texture({ width, height })
    map.colorSpace = THREE.SRGBColorSpace
    const radius = [1725, 1230, 980][layer]
    const fullHeight = radius * Math.PI / 8 * 1.25
    const band = cityBand(map, {}, layer, radius, fullHeight)
    assert.equal(band.material.uniforms.city.value, map)
    assert.equal(map.colorSpace, THREE.NoColorSpace)
    assert.equal(map.magFilter, THREE.NearestFilter)
    assert.equal(map.minFilter, THREE.NearestFilter)
    assert.equal(map.generateMipmaps, false)
    assert.ok(band.geometry.parameters.height < fullHeight)
    const { position, uv } = band.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      // Every original pixel row must cover the same world-space height.
      const y = position.getY(i) + band.position.y
      assert.ok(Math.abs(y - uv.getY(i) * height * fullHeight / 256) < 1e-4)
      const angle = Math.atan2(-position.getX(i), -position.getZ(i))
      assert.ok(Math.abs(uv.getX(i) - (0.5 + angle / (2 * Math.PI))) < 1e-6)
    }
  }
})

test('skyline palettes use direct sRGB only for screen output and keep the linear mirror path', () => {
  const map = new THREE.Texture({ width: 4096, height: 208 })
  const { material } = cityBand(map, {}, 1, 1230, 603)
  for (const outputColorSpace of [THREE.SRGBColorSpace, THREE.LinearSRGBColorSpace, THREE.SRGBColorSpace]) {
    const shader = { outputColorSpace, fragmentShader: material.fragmentShader }
    material.onBeforeCompile(shader)
    assert.equal(shader.fragmentShader.includes('#define DIRECT_SRGB_OUTPUT'), outputColorSpace === THREE.SRGBColorSpace)
    assert.match(shader.fragmentShader, /linearToOutputTexel\(sRGBTransferEOTF/)
  }
})
