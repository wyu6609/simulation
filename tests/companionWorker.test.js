import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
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
      received = structuredClone(payload, { transfer })
      assert.ok(transfer.every(buffer => buffer.byteLength === 0))
      worker.onmessage({ data: received })
    },
  })
  await import(worker.url.href)
  assert.ok(worker.terminated)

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
