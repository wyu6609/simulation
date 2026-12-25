import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'

function coatAt(mesh, bone, x, y, z) {
  const { position, color, skinIndex } = mesh.geometry.attributes
  let nearest = Infinity, index = -1
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== bone) continue
    const distance = (position.getX(i) - x) ** 2 + (position.getY(i) - y) ** 2 +
      (position.getZ(i) - z) ** 2
    if (distance < nearest) { nearest = distance; index = i }
  }
  assert.ok(index >= 0 && nearest < 1.6, 'marking sample should be on the named body part')
  return new THREE.Color(color.getX(index), color.getY(index), color.getZ(index))
}
const lightness = color => (color.r + color.g + color.b) / 3

test('reference coats preserve each cat’s individual blaze, body, and sock pattern', () => {
  const { cats } = createCats(new THREE.Scene())
  for (const cat of cats) {
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    assert.ok(mesh.geometry.attributes.normal.count === mesh.geometry.attributes.position.count)
    assert.ok(mesh.geometry.index, 'reuse vertices across triangles')
    assert.ok(mesh.geometry.attributes.position.count < 20000, 'keep the rigid-skinned mesh efficient')
    const blaze = lightness(coatAt(mesh, 1, 0, 2, 8))
    const cheek = lightness(coatAt(mesh, 1, 7, 2, 6))
    const paw = lightness(coatAt(mesh, 8, 0, 1, 3.5))
    const back = lightness(coatAt(mesh, 0, 0, 9, -2))
    if (cat.name === 'Loki') {
      assert.ok(blaze < 0.35 && paw < 0.35, 'Loki has no white blaze or socks')
    } else {
      assert.ok(blaze > 0.7 && paw > 0.7 && cheek < 0.36, 'white blaze and socks, gray eye mask')
    }
    assert.ok(back < 0.36, 'all four cats have gray backs, not white coats')
  }
})

test('Shadow and Snowball have darker gray coats and restrained white body patches', () => {
  const { cats } = createCats(new THREE.Scene())
  function torsoColors(cat) {
    const { color, skinIndex } = cat.root.getObjectByProperty('isSkinnedMesh', true).geometry.attributes
    const gray = new THREE.Color(0, 0, 0)
    let grayCount = 0, whiteCount = 0, total = 0
    for (let i = 0; i < color.count; i++) {
      if (skinIndex.getX(i) !== 0) continue
      total++
      const sample = new THREE.Color(color.getX(i), color.getY(i), color.getZ(i))
      const value = lightness(sample)
      if (value > 0.65) whiteCount++
      if (value < 0.25) { gray.add(sample); grayCount++ }
    }
    return { gray: gray.multiplyScalar(1 / grayCount), white: whiteCount / total }
  }
  const ninja = torsoColors(cats[0])
  for (const cat of [cats[1], cats[3]]) {
    const coat = torsoColors(cat)
    assert.ok(lightness(coat.gray) < lightness(ninja.gray) * 0.70)
    assert.ok(Math.max(coat.gray.r, coat.gray.g, coat.gray.b) - Math.min(coat.gray.r, coat.gray.g, coat.gray.b) < 0.02)
    assert.ok(coat.white < ninja.white * 0.55)
  }
})

test('the compact cat shader has one full-strength joint per vertex and preserves coat precision', () => {
  for (const { root } of createCats(new THREE.Scene()).cats) {
    const mesh = root.getObjectByProperty('isSkinnedMesh', true)
    const { color, normal, skinWeight, skinIndex } = mesh.geometry.attributes
    assert.ok(normal.normalized && normal.array instanceof Int16Array)
    assert.ok(color.normalized && color.array instanceof Uint16Array)
    for (let i = 0; i < skinWeight.count; i++) {
      assert.equal(skinWeight.getX(i), 1)
      assert.equal(skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i), 0)
      assert.ok(skinIndex.getX(i) < mesh.skeleton.bones.length)
    }
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader }
    mesh.material.onBeforeCompile(shader)
    assert.equal(shader.vertexShader.match(/getBoneMatrix\(/g)?.length, 1)
    assert.doesNotMatch(shader.vertexShader, /#include <(?:skinbase|skinnormal|skinning)_vertex>/)
  }
})
