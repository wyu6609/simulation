import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { disposeRooms } from '../src/disposeRooms.js'
import { createCats } from '../src/cats.js'
import { coatMap } from '../src/catFur.js'

const pets = () => createCats(new THREE.Scene(), () => 0.8).cats
const rig = cat => cat.root.getObjectByProperty('isSkinnedMesh', true)
const eye = (cat, metres) => cat.root.position.clone().add(new THREE.Vector3(0, 0, metres))

test('the shared coat map is released once for both baked and cached rigs', t => {
  const release = t.mock.method(coatMap, 'dispose').mock
  let data
  for (let pass=1;pass<=2;pass++) {
    const scene = new THREE.Scene()
    createCats(scene,()=>.8,undefined,undefined,{data,save(next){data=next}})
    assert.ok(data)
    disposeRooms(scene)
    assert.equal(release.callCount(),pass)
  }
})

test('distant cats draw fewer triangles using the same coats, bones and stripe rows', () => {
  const buffers = new Set()
  for (const cat of pets()) {
    const mesh = rig(cat)
    const full = mesh.geometry
    cat.update(0.1, 0.1, eye(cat, 5))
    const far = mesh.geometry
    assert.equal(rig(cat), mesh)
    assert.equal(far.attributes, full.attributes)
    assert.ok(far.index.count < 0.4 * full.index.count)
    buffers.add(full.index)
    buffers.add(far.index)
    const { position, skinIndex } = far.attributes
    const rows = new Set()
    for (let i = 0; i < far.index.count; i += 3) {
      const bone = skinIndex.getX(far.index.getX(i))
      for (let j = i; j < i + 3; j++) {
        const vertex = far.index.getX(j)
        assert.ok(vertex < position.count)
        assert.equal(skinIndex.getX(vertex), bone, 'never bridge separate joints')
        if (bone === 0) rows.add(position.getZ(vertex))
      }
    }
    // The rotated back's longitudinal rows carry the tabby stripes.
    for (const i of full.index.array) {
      if (skinIndex.getX(i) === 0 && position.getZ(i) < 0) assert.ok(rows.has(position.getZ(i)))
    }
  }
  assert.equal(buffers.size, 2, 'the four rigs share their near and far indices')
})

test('small changes in distance keep the same detail, and pets and pickups restore it immediately', () => {
  for (const cat of pets()) {
    const mesh = rig(cat)
    const full = mesh.geometry
    cat.update(0.1, 0.1, eye(cat, 2.7))
    assert.equal(mesh.geometry, full)
    cat.update(0.2, 0.1, eye(cat, 3.1))
    const far = mesh.geometry
    assert.notEqual(far, full)
    cat.update(0.3, 0.1, eye(cat, 2.7))
    assert.equal(mesh.geometry, far)
    cat.update(0.4, 0.1, eye(cat, 2))
    assert.equal(mesh.geometry, full)
    cat.update(0.5, 0.1, eye(cat, 4))
    cat.pet()
    assert.equal(mesh.geometry, full)
    cat.update(0.8, 0.3, eye(cat, 4))
    assert.ok(cat.reacting && mesh.geometry === full)
    cat.update(3, 2.2, eye(cat, 4))
    assert.equal(mesh.geometry, far)
    assert.ok(cat.carry())
    assert.equal(mesh.geometry, full)
    cat.update(3.5, 0.5, eye(cat, 5))
    assert.equal(mesh.geometry, full)
  }
})

test('picking a distant cat returns the full-resolution face without changing its render geometry', () => {
  for (const cat of pets()) {
    const mesh = rig(cat)
    const full = mesh.geometry
    const origin = eye(cat, 3.3)
    cat.update(0.1, 0.1, origin)
    cat.root.updateMatrixWorld(true)
    const far = mesh.geometry
    const head = mesh.skeleton.bones[1].getWorldPosition(new THREE.Vector3())
    const ray = new THREE.Raycaster(origin, head.sub(origin).normalize(), 0, 3.75)
    const hits = []
    mesh.raycast(ray, hits)
    assert.ok(hits.length > 0)
    assert.equal(mesh.geometry, far)
    mesh.geometry = full
    const expected = []
    THREE.SkinnedMesh.prototype.raycast.call(mesh, ray, expected)
    assert.deepEqual(hits, expected)
  }
})

test('mobile Medium keeps close cat poses and retires both index buffers after a context loss',()=>{
  for (const cat of pets()) {
    const mesh = rig(cat)
    const full = mesh.geometry
    cat.update(.1, .1, eye(cat,2.3),false,true)
    const far = mesh.geometry
    assert.notEqual(far,full)
    cat.update(.2, .1, eye(cat,2),false,true)
    assert.equal(mesh.geometry,far)
    cat.update(.3, .1, eye(cat,1.6),false,true)
    assert.equal(mesh.geometry,full)
    let retired = 0
    for (const geo of [far,full]) geo.addEventListener('dispose',()=>retired++)
    disposeRooms(cat.root)
    assert.equal(retired,2)
    cat.update(.4, .1, eye(cat,2.4),false,true)
    assert.equal(mesh.geometry,far)
    disposeRooms(cat.root)
    assert.equal(retired,4)
  }
})

test('hidden travel and deferred distant poses catch up on the first visible frame', () => {
  const visible = pets(), hidden = pets()
  const camera = new THREE.Vector3(8, 1, 8)
  for (const id of [0, 2]) {
    const a = visible[id], b = hidden[id]
    const bones = rig(b).skeleton.bones
    const prior = bones[0].position.clone()
    b.root.visible = false
    for (let frame = 1; frame <= 120; frame++) {
      for (const cat of [a, b]) cat.update(frame / 60, 1 / 60, camera, false, true)
      assert.deepEqual(a.root.position, b.root.position)
    }
    assert.deepEqual(bones[0].position, prior, 'the hidden torso was left alone')
    b.root.visible = true
    // Resting rigs can skip this sample on Medium. Roaming rigs
    // can reappear in reflections before the next simulation tick.
    if (id === 0) for (const cat of [a, b]) cat.update(2.01, .01, camera, false, true)
    for (const cat of [a, b]) cat.root.updateMatrixWorld(true)
    const expected = rig(a).skeleton.bones
    for (let i = 0; i < bones.length; i++) {
      assert.deepEqual(bones[i].matrixWorld, expected[i].matrixWorld, 'pose on first exposure')
    }
  }
})

for (const [name,low,balanced] of [['Low',true,false],['Medium',false,true]])
test(`${name} peripheral hammock cats keep interactive detail on focus, pickup and return to the regular view`,()=>{
  const scene = new THREE.Scene()
  const pets = createCats(scene, () => .35)
  const eye = new THREE.Vector3(.015,1.229,1.26)
  const gaze = new THREE.Vector3(0,0,-1)
  const sitting = pets.cats.filter(cat => cat.hammock)
  assert.equal(sitting.length,2)
  const full = sitting.map(cat=>rig(cat).geometry)
  pets.update(.1,.1,eye,low,balanced,gaze)
  for (const [i,cat] of sitting.entries()) {
    const mesh=rig(cat)
    assert.ok(mesh.geometry.index.count < full[i].index.count*.3)
    const towards=cat.root.position.clone().sub(eye).normalize()
    pets.update(.2,.1,eye,low,balanced,towards)
    assert.equal(mesh.geometry,full[i])
    pets.update(.3,.1,eye,low,balanced,gaze)
    assert.notEqual(mesh.geometry,full[i])
    pets.update(.4,.1,eye,false,true)
    assert.equal(mesh.geometry,full[i])
    pets.update(.5,.1,eye,low,balanced,gaze)
    cat.pet()
    assert.equal(mesh.geometry,full[i])
    pets.update(.6,.1,eye,low,balanced,gaze)
    assert.equal(mesh.geometry,full[i])
    assert.ok(cat.carry())
    pets.update(.7,.1,eye,low,balanced,gaze)
    assert.equal(mesh.geometry,full[i])
  }
})

test('a fast desk sweep does not repeatedly restore full hammock geometry; stopping and petting do',()=>{
  const scene = new THREE.Scene()
  const pets = createCats(scene,()=>.35)
  const eye = new THREE.Vector3(.015,1.229,1.26)
  const hammockCats = pets.cats.filter(c=>c.hammock)
  const originals = hammockCats.map(cat=>rig(cat).geometry)
  for (const [i,cat] of hammockCats.entries()) {
    const mesh = rig(cat), full = originals[i]
    const towards = cat.root.position.clone().sub(eye).normalize()
    pets.update(.1,.1,eye,true,false,towards,true)
    const far = mesh.geometry
    assert.notEqual(far,full)
    for (let i=2;i<12;i++) {
      pets.update(i*.1,.1,eye,true,false,towards,true)
      assert.equal(mesh.geometry,far)
    }
    pets.update(1.2,.1,eye,true,false,towards,false)
    assert.equal(mesh.geometry,full)
    pets.update(1.3,.1,eye,true,false,towards,true)
    cat.pet()
    pets.update(1.4,.1,eye,true,false,towards,true)
    assert.equal(mesh.geometry,full)
  }
})
