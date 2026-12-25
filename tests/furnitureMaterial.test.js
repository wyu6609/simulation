import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { finishCode, finishFurniture } from '../src/furnitureMaterial.js'
import { createInterior } from '../src/interior.js'
import { createFixtures } from '../src/fixtures.js'

test('wood follows the long axis, and marks are confined to their own batches', () => {
  const oak = 0xba895f
  assert.equal(finishCode('Bedroom', oak, 2, 0.3, 1), 1)
  assert.equal(finishCode('Bedroom', oak, 0.1, 2, 0.1), 2)
  assert.equal(finishCode('Bedroom', oak, 0.6, 0.1, 2), 3)
  assert.equal(finishCode('Apartment', oak), 0)
  assert.equal(finishCode('Desk chair', 0x5f596d), 4)
  assert.equal(finishCode('Desk', 0x88889a), 5)
  assert.equal(finishCode('Gaming PC', 0x88889a), 0)
})

test('a shared two-channel tile filters toward neutral at a distance', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry())
  const surface = mesh.material
  finishFurniture(mesh, [])
  assert.equal(mesh.material, surface)
  finishFurniture(mesh, [[0, 4, 1], [8, 4, 4]])
  assert.deepEqual([...mesh.geometry.attributes.finishCode.array.slice(0, 12)], [1,1,1,1, 0,0,0,0, 4,4,4,4])
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} }
  mesh.material.onBeforeCompile(shader)
  assert.match(shader.vertexShader, /attribute float finishCode/)
  assert.match(shader.fragmentShader, /texture2D\(fibres/)
  const tile = shader.uniforms.fibres.value
  assert.equal(tile.format, THREE.RGFormat)
  assert.equal(tile.generateMipmaps, true)
  assert.equal(tile.minFilter, THREE.LinearMipmapLinearFilter)
  assert.ok(tile.image.data.byteLength <= 32768)
  for (const channel of [0, 1]) {
    const values = tile.image.data.filter((_, i) => i % 2 === channel)
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    assert.ok(Math.abs(mean - 127.5) < 0.5)
    assert.ok(values.some(value => value < 85) && values.some(value => value > 170))
  }
})

test('material tags stay separate from room lighting, mirrors, screens and granite', () => {
  const scene = new THREE.Scene()
  const fixtures = createFixtures()
  createInterior(scene, undefined, undefined, fixtures)
  const bedroom = scene.getObjectByName('Bedroom')
  const { position, color, finishCode: tags } = bedroom.geometry.attributes
  assert.equal(tags.count, position.count)
  assert.equal(tags.array.byteLength, position.count)
  const originalTags = tags.array.slice()
  const originalColors = color.array.slice()
  fixtures.toggle('bedLeft')
  assert.notDeepEqual(color.array, originalColors)
  assert.deepEqual(tags.array, originalTags)
  fixtures.toggle('bedLeft')
  assert.deepEqual(color.array, originalColors)
  assert.equal(scene.getObjectByName('Lounge').material, bedroom.material)
  for (const name of ['Apartment', 'Granite counters', 'Light fixtures', 'Contact shadows', 'Walnut floor']) {
    assert.equal(scene.getObjectByName(name).geometry.attributes.finishCode, undefined)
  }
})
