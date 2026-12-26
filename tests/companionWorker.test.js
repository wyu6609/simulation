import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { makeWalker } from '../src/player/walker.js'
import { kitchenCompanion } from '../src/companion.js'
import { prepareCompanionGeometry } from '../src/companionWorker.js'

function stub(t, name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable:true, value })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous)
    else delete globalThis[name]
  })
}

function setup(t) {
  let worker
  stub(t, 'Worker', class {
    constructor(url) { this.url = url; worker = this }
    terminate() { this.terminated = true }
  })
  const handle = prepareCompanionGeometry()
  return { worker, handle }
}

test('worker and fallback produce identical garments, hair, LODs and animated facial and finger poses', async t => {
  const { worker, handle } = setup(t)
  let received
  stub(t, 'self', {
    postMessage(payload, transfer) {
      const data = structuredClone(payload, { transfer })
      if (!data.driver) received = data
      assert.ok(transfer.every(buffer => buffer.byteLength === 0))
      worker.onmessage({ data })
    },
  })
  await import(worker.url.href)
  assert.ok(worker.terminated)

  const remote = makeWalker(handle), fallback = makeWalker()
  remote.prepareHead()
  fallback.prepareHead()
  assert.equal(handle.takeDriver(),null)
  const getFace = rig => rig.root.getObjectByName('Player head').children[0]
  for (const blink of [0,.5,1,0]) {
    getFace(remote).userData.blink(blink)
    getFace(fallback).userData.blink(blink)
    for (const [i,part] of getFace(fallback).children.entries()) {
      const actual = getFace(remote).children[i].geometry
      assert.deepEqual(actual.index.array, part.geometry.index.array)
      assert.deepEqual(actual.drawRange, part.geometry.drawRange)
      for (const [key,a] of Object.entries(part.geometry.attributes)) assert.deepEqual(actual.attributes[key].array,a.array)
    }
  }
  const prepared = new Scene(), local = new Scene()
  const update = kitchenCompanion(prepared, handle)
  const reference = kitchenCompanion(local)
  update.prepare()
  assert.equal(handle.take(), null)
  const parts = prepared.getObjectsByProperty('isMesh', true)
  for (const time of [0, 2.13, 5.4, 7.67, 9.5, 13.1]) {
    update(time, .016, true)
    reference(time, .016, true)
    const originals = local.getObjectsByProperty('isMesh', true)
    assert.equal(parts.length, originals.length)
    for (const [i, mesh] of parts.entries()) {
      assert.deepEqual(mesh.morphTargetInfluences, originals[i].morphTargetInfluences)
    }
  }
  const transferred = Object.values(received).flatMap(group =>
    Object.values(group).map(g => g.attributes.position[0]))
  const originals = local.getObjectsByProperty('isMesh', true)
  for (const [i, mesh] of parts.entries()) {
    const g = mesh.geometry, ref = originals[i].geometry
    assert.ok(transferred.includes(g.attributes.position.array))
    assert.deepEqual(g.index.array, ref.index.array)
    assert.deepEqual(g.drawRange, ref.drawRange)
    assert.equal(g.morphTargetsRelative, ref.morphTargetsRelative)
    assert.deepEqual(g.morphAttributes.position?.map(p=>p.array), ref.morphAttributes.position?.map(p=>p.array))
    for (const [name, attr] of Object.entries(ref.attributes)) {
      const actual = g.attributes[name]
      assert.deepEqual(actual.array, attr.array)
      assert.equal(actual.itemSize, attr.itemSize)
      assert.equal(actual.normalized, attr.normalized)
      assert.equal(actual.isFloat16BufferAttribute, attr.isFloat16BufferAttribute)
    }
  }
})

test('a turn before the worker finishes builds synchronously once and cancels pending work', t => {
  const { worker, handle } = setup(t)
  const scene = new Scene()
  const tick = kitchenCompanion(scene, handle)
  tick(1, .016, true)
  assert.ok(worker.terminated)
  assert.equal(worker.onmessage, null)
  const hair = scene.getObjectByName('Companion hair')
  assert.ok(hair?.skeleton)
  tick.prepareFace()
  tick.prepare()
  assert.equal(scene.getObjectByName('Companion hair'), hair)
})

test('a blocked worker leaves the local fallback available', t => {
  stub(t, 'Worker', class { constructor() { throw Error('Blocked by browser') } })
  assert.equal(prepareCompanionGeometry(), null)
})

for (const action of ['onerror', 'onmessageerror', 'dispose']) {
  test('worker teardown cancels pending results upon ' + action, t => {
    const { worker, handle } = setup(t)
    if (action === 'dispose') handle.dispose()
    else worker[action]({preventDefault(){}})
    assert.ok(worker.terminated)
    assert.equal(worker.onmessage, null)
    assert.ok(!handle.take())
  })
}

test('only distant constrained Safe Mode poses use the slower cadence and re-entry is immediate', () => {
  const scene = new Scene()
  const tick = kitchenCompanion(scene)
  const far = new Vector3(7, 1, 6)
  scene.userData.tier = 0
  scene.userData.constrained = true
  const pose = (time, eye = far) => {
    tick(time, .016, false, eye)
    return scene.getObjectByName('Companion hair').morphTargetInfluences.slice()
  }
  const first = pose(1)
  assert.deepEqual(pose(1.05), first)
  const anchor = scene.getObjectByName('Companion')
  anchor.visible = false
  tick(1.06, .016, false, far)
  anchor.visible = true
  const restored = pose(1.07)
  assert.notDeepEqual(restored, first)
  assert.notDeepEqual(pose(1.08, new Vector3(.5, 1, 4)), restored)
  scene.userData.constrained = false
  assert.notDeepEqual(pose(2), pose(2.05))
})

test('the kitchen can consume its packet without losing the pending reflection', t => {
  const {worker,handle} = setup(t)
  assert.equal(handle.ready,false)
  worker.onmessage({ data:{head:{},body:{}} })
  assert.equal(handle.ready,true)
  assert.deepEqual(handle.take(),{head:{},body:{}})
  assert.equal(handle.ready,false)
  assert.equal(handle.take(),null)
  assert.ok(!worker.terminated)
  const closed = new Float64Array([.1,.5])
  assert.equal(handle.driverReady,false)
  worker.onmessage({ data:{driver:{},closed} })
  assert.equal(handle.driverReady,true)
  assert.ok(worker.terminated)
  assert.deepEqual(handle.takeDriver(),{surfaces:{},closed})
  assert.equal(handle.driverReady,false)
  assert.equal(handle.takeDriver(),null)
})

test('the complete kitchen and mirror pair can be restored without launching another worker', async t => {
  const { validCharacters } = await import('../src/characterCache.js')
  let worker, launches = 0, saved
  stub(t, 'Worker', class {
    constructor(url) { launches++; this.url = url; worker = this }
    terminate() {}
  })
  stub(t, 'self', {
    postMessage(payload, transfer) {
      worker.onmessage({ data:structuredClone(payload, {transfer}) })
    },
  })
  const writer = { save(data) { saved = structuredClone(data) }, close() {} }
  const cold = prepareCompanionGeometry(Promise.resolve(writer))
  await Promise.resolve()
  await import(worker.url.href+'?cold')
  assert.ok(validCharacters(saved))
  const warm = prepareCompanionGeometry(Promise.resolve({data:structuredClone(saved)}))
  await Promise.resolve()
  assert.equal(launches,1)
  assert.ok(warm.ready)
  assert.ok(warm.driverReady)
  const previous = cold.takeDriver(), current = warm.takeDriver()
  assert.deepEqual(previous.closed,current.closed)
  assert.notEqual(previous.closed,current.closed)
  assert.deepEqual(previous.surfaces.eyes.attributes.position.array,current.surfaces.eyes.attributes.position.array)
  const first = cold.take(), second = warm.take()
  for (const group of ['head','body']) {
    for (const [key,g] of Object.entries(first[group])) {
      const restored = second[group][key]
      assert.deepEqual(g.index.array,restored.index.array)
      assert.deepEqual(g.drawRange,restored.drawRange)
      assert.deepEqual(g.morphAttributes.position?.map(p=>p.array),restored.morphAttributes.position?.map(p=>p.array))
      for (const [name,a] of Object.entries(g.attributes)) {
        assert.deepEqual(a.array,restored.attributes[name].array)
        assert.notEqual(a.array.buffer,restored.attributes[name].array.buffer)
      }
    }
  }
  assert.equal(warm.take(),null)
  assert.equal(warm.takeDriver(),null)
  for (const corrupt of [
    data => { delete data.body.foot },
    data => { data.driver.frame.index[0] = 65535 },
    data => { data.head.hair.attributes.skinWeight[0] = new Uint8Array(3) },
    data => { delete data.body.palm.morphs[2] },
    data => { data.closed = new Float64Array(2) },
  ]) {
    const bad = structuredClone(saved)
    corrupt(bad)
    assert.equal(validCharacters(bad),false)
  }
})

test('canceled and already consumed character builds never replace a cached pair', async t => {
  let worker, closes = 0
  stub(t,'Worker',class {
    constructor() { worker = this }
    terminate() {}
  })
  const writer = {save(){assert.fail('partial save')},close(){closes++}}
  const pending = prepareCompanionGeometry(Promise.resolve(writer))
  pending.dispose()
  await Promise.resolve()
  assert.equal(worker,undefined)
  const early = prepareCompanionGeometry(Promise.resolve(writer))
  await Promise.resolve()
  worker.onmessage({data:{head:{},body:{}}})
  assert.ok(early.take())
  worker.onmessage({data:{driver:{},closed:new Float64Array()}})
  assert.ok(early.takeDriver())
  assert.equal(closes,2)
})
