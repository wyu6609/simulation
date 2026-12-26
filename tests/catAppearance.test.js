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

test('resting paw contacts survive petting, pickup and a completed return blend', () => {
  const { cats } = createCats(new THREE.Scene())
  for (const cat of cats.slice(0, 2)) {
    const { bones } = cat.root.getObjectByProperty('isSkinnedMesh', true).skeleton
    const paws = () => bones.slice(6, 18).map(bone => {
      bone.updateMatrix()
      return bone.matrix.clone()
    })
    const resting = paws()
    const atRest = () => paws().every((matrix,i) => matrix.equals(resting[i]))
    const eye = cat.root.position.clone().add(new THREE.Vector3(0, 0, 1))
    cat.pet()
    cat.update(.3, .3, eye)
    assert.ok(atRest())
    assert.ok(cat.carry())
    cat.update(.8, .5, eye)
    assert.ok(!atRest())
    assert.ok(cat.release(() => ({ done: true })))
    cat.update(.9, .1, eye)
    assert.ok(!atRest())
    cat.update(1.3, .4, eye)
    assert.ok(atRest())
    cat.update(1.4, .1, eye)
    assert.ok(atRest())
  }
})

test('reference coats preserve each cat’s individual blaze, body, and sock pattern', () => {
  const { cats } = createCats(new THREE.Scene())
  for (const cat of cats) {
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    assert.ok(mesh.geometry.attributes.normal.count === mesh.geometry.attributes.position.count)
    assert.ok(mesh.geometry.index, 'reuse vertices across triangles')
    assert.ok(mesh.geometry.attributes.position.count < 20000, 'keep the rigid-skinned mesh efficient')
    const blaze = lightness(coatAt(mesh, 1, 0, 1, 7))
    const cheek = lightness(coatAt(mesh, 1, 5, 1.5, 5))
    const paw = lightness(coatAt(mesh, 8, 0, 1, 3.5))
    const back = lightness(coatAt(mesh, 0, 0, 8.6, -2))
    if (cat.name === 'Loki') {
      assert.ok(blaze < 0.35 && paw < 0.35, 'Loki has no white blaze or socks')
    } else {
      assert.ok(blaze > 0.7 && paw > 0.7 && cheek < 0.36, 'white blaze and socks, gray eye mask')
    }
    assert.ok(back < 0.36, 'all four cats have gray backs, not white coats')
  }
})

test('Pearl hatch order stays independent of apartment perches and the four face patterns are distinct', () => {
  const { cats } = createCats(new THREE.Scene())
  const order = ['Ninja','Shadow','Loki','Snowball']
  const faces = new Set()
  for (const [i,name] of order.entries()) {
    const {root} = cats.find(c=>c.name===name)
    const mesh = root.getObjectByProperty('isSkinnedMesh',true)
    const coat = coatAt(mesh,0,0,8.6,-2)
    const tone = new THREE.Color([0x57545a,0x958980,0x746e68,0x908883][i])
    // The top of the back has 1.1x diffuse gain and 1.13x lightness.
    for (const channel of ['r','g','b']) assert.ok(Math.abs(coat[channel]-tone[channel]*1.1*1.13)<.01,name)
    const iris = root.getObjectByName('Irides')
    assert.equal(iris.parent,mesh.skeleton.bones[1])
    assert.equal(iris.geometry.morphAttributes.position.length,1)
    assert.ok(iris.geometry.morphAttributes.position[0].array.every(Number.isFinite))
    faces.add(iris.material.map.image.data.slice(128*245,128*260).join(','))
    assert.equal(iris.morphTargetInfluences[0]>.9,name==='Shadow')
  }
  assert.equal(faces.size,4)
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

test('fur fringes follow the ears, chest and tail only on the close rig', () => {
  const maps = new Set()
  for (const cat of createCats(new THREE.Scene()).cats) {
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    const { skinIndex } = mesh.geometry.attributes
    const start = mesh.material.userData.furStart
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} }
    mesh.material.onBeforeCompile(shader)
    maps.add(shader.uniforms.coatMap.value)
    assert.equal(shader.uniforms.fringeStart.value, start)
    assert.match(shader.fragmentShader, /discard;/)
    assert.match(shader.fragmentShader, /wrapped \* directLight.color/)
    const bones = new Set()
    assert.equal((skinIndex.count - start) % 4, 0)
    for (let i = start; i < skinIndex.count; i += 4) {
      bones.add(skinIndex.getX(i))
      for (let j = 1; j < 4; j++) assert.equal(skinIndex.getX(i + j), skinIndex.getX(i))
    }
    assert.deepEqual([...bones], [0, 4, 5, ...Array.from({ length: 12 }, (_, i) => i + 18)])
    assert.ok(mesh.geometry.index.array.some(id => id >= start))
    cat.update(0.1, 0.1, new THREE.Vector3(100, 0, 100))
    assert.ok(mesh.geometry.index.array.every(id => id < start))
  }
  assert.equal(maps.size, 1)
})
