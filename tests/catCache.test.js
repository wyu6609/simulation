import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Scene, Vector3 } from 'three'
import { createCats } from '../src/cats.js'
import { readCatCache, validCats } from '../src/catCache.js'

function build(cache) {
  return createCats(new Scene(), () => .35, undefined, undefined, cache).cats
}

test('restored coats retain shared topology, independent poses, detailed picking and expressions', () => {
  let data
  const cold = build({ save(packet) { data = structuredClone(packet) } })
  assert.ok(validCats(data))
  const warm = build({ data, save() { assert.fail('rewrote a cache hit') } })
  const near = new Set(), far = new Set(), bindings = new Set()
  for (const [i, cat] of warm.entries()) {
    const original = cold[i]
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    const reference = original.root.getObjectByProperty('isSkinnedMesh', true)
    assert.notEqual(mesh.skeleton, reference.skeleton)
    assert.equal(mesh.geometry.attributes.position.array, data.models[i].vertices)
    assert.equal(mesh.material.userData.furStart, reference.material.userData.furStart)
    const full = mesh.geometry.index
    near.add(full)
    bindings.add(mesh.geometry.attributes.skinIndex)
    const eyes = cat.root.getObjectByName('Irides'), otherEyes = original.root.getObjectByName('Irides')
    assert.deepEqual(eyes.material.map.image.data, otherEyes.material.map.image.data)
    assert.deepEqual(eyes.geometry.morphAttributes.position[0].array, otherEyes.geometry.morphAttributes.position[0].array)
    const eye = cat.root.position.clone().add(new Vector3(0,1,5))
    for (const actor of [cat, original]) {
      actor.meow()
      actor.update(.1,.1,eye)
      actor.root.updateMatrixWorld(true)
    }
    far.add(mesh.geometry.index)
    assert.notEqual(mesh.geometry.index, full)
    assert.deepEqual(mesh.geometry.index.array, reference.geometry.index.array)
    for (const [name, attr] of Object.entries(mesh.geometry.attributes)) {
      assert.deepEqual(attr.array, reference.geometry.attributes[name].array)
    }
    const hits = rig => {
      const aim = rig.skeleton.bones[0].getWorldPosition(new Vector3())
      const origin = aim.clone().add(new Vector3(.89,.34,.17))
      const ray = new Raycaster(origin,aim.sub(origin).normalize(),0,3.75)
      return ray.intersectObject(rig, false).map(h => [h.distance,h.faceIndex])
    }
    const expected = hits(reference)
    assert.ok(expected.length)
    assert.deepEqual(hits(mesh), expected)
    cat.pet()
    assert.equal(mesh.geometry.index, full)
    assert.equal(reference.geometry.index.count, data.models[i].distant.length)
  }
  assert.equal(near.size,1)
  assert.equal(far.size,1)
  assert.equal(bindings.size,1)
})

test('reject truncated geometry, broken picking bounds, missing models and malformed eyes', () => {
  let data
  build({save(packet) { data = packet }})
  const bad = change => {
    const record = structuredClone(data)
    change(record)
    assert.equal(validCats(record), false)
  }
  bad(record => record.models.pop())
  bad(record => delete record.models[2])
  bad(record => delete record.models[0].face.changes[0])
  bad(record => record.models[1].full[0] = 65535)
  bad(record => record.models[1].skinIndex[0] = 255)
  bad(record => record.models[1].vertices = record.models[1].vertices.subarray(3))
  bad(record => record.models[2].parts[0].bone = 99)
  bad(record => record.models[0].face.changes = [])
  bad(record => record.models[3].face.eyes.closed = null)
  bad(record => record.pixels[2] = new Uint8Array())
  assert.equal(validCats(null),false)
})

function storage(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis,'indexedDB')
  t.after(() => {
    if (old) Object.defineProperty(globalThis,'indexedDB',old)
    else delete globalThis.indexedDB
  })
  const db = {}
  Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:db})
  return db
}

test('a changed generator replaces the same record and failed writes preserve fallback', async t => {
  const db = storage(t)
  let saved, quota = false, closes = 0
  const read = {}
  const table = {
    get() { return read },
    put(record, key) {
      if (quota) throw Error('quota')
      assert.equal(key,'cats')
      saved = structuredClone(record)
    },
  }
  const connection = {
    transaction() { return {objectStore:() => table} },
    close() { closes++ },
  }
  function visit(revision) {
    const request = {result:connection}
    db.open = () => request
    const pending = readCatCache(revision)
    request.onsuccess()
    read.result = structuredClone(saved)
    read.onsuccess()
    return pending
  }
  const first = await visit('original')
  assert.ok(first.save)
  build(first)
  const next = await visit('original')
  assert.ok(next.data)
  assert.equal(next.save,undefined)
  const stale = await visit('changed')
  assert.equal(stale.data,undefined)
  stale.save(next.data)
  assert.equal(saved.revision,'changed')
  quota = true
  const full = await visit('newest')
  assert.doesNotThrow(() => full.save(next.data))
  assert.equal(saved.revision,'changed')
  assert.equal(closes,4)
})

test('slow startup does not consume the storage timeout or close an early writable result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const db = storage(t)
  for (const early of [true, false]) {
    let finish, closed = false, writes = 0
    const setup = new Promise(resolve => { finish = resolve })
    const read = {}
    const table = { get: () => read, put() { writes++ } }
    const request = { result:{
      transaction: () => ({ objectStore: () => table }),
      close() { closed = true },
    } }
    db.open = () => request
    const pending = readCatCache('current', setup)
    request.onsuccess()
    if (early) read.onsuccess()
    t.mock.timers.tick(200)
    finish()
    await setup
    t.mock.timers.tick(early ? 200 : 79)
    if (!early) read.onsuccess()
    const result = await pending
    assert.equal(closed, false)
    result.save({})
    assert.equal(writes, 1)
    assert.equal(closed, true)
  }
})

test('unavailable, blocked and slow storage fall back and close late connections', async t => {
  const db = storage(t)
  db.open = () => { throw new Error('disabled') }
  assert.equal(await readCatCache('current'), null)
  for (const event of ['onerror','onblocked','timeout']) {
    let closed = false
    const request = { result:{close() { closed = true }} }
    db.open = () => request
    const result = readCatCache('current')
    if (event !== 'timeout') request[event]()
    assert.equal(await result, null)
    request.onsuccess()
    assert.ok(closed)
  }
})

test('a brand new model store can save without waiting for an empty read', async t => {
  const db = storage(t)
  let created, written, closed = false
  const request = {result:{
    createObjectStore(name) { created = name },
    transaction(name, mode) {
      assert.equal(name,created)
      assert.equal(mode,'readwrite')
      return {objectStore:()=>({put(record,key) { written = {record,key} }})}
    },
    close() { closed = true },
  }}
  db.open = () => request
  const pending = readCatCache('first')
  request.onupgradeneeded()
  request.onsuccess()
  const entry = await pending
  assert.equal(created,'models')
  entry.save({models:[]})
  assert.deepEqual(written,{key:'cats',record:{revision:'first',data:{models:[]}}})
  assert.ok(closed)
})
