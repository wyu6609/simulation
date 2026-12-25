import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Scene } from 'three'
import { prepareWalk } from '../src/prepareWalk.js'

function fixture(tier) {
  const room = new Scene(), river = new Scene(), hudson = new Group()
  hudson.name = 'Hudson'
  river.add(hudson)
  const bay = new Group()
  bay.name = 'Bay'
  hudson.add(bay)
  for (const name of ['Refrigerator','Vanity mirror']) {
    const root = new Group()
    root.visible = false
    root.name = name
    room.add(root)
  }
  const calls = []
  let ready = true, target = null
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value },
    compile(root, camera, scene) {
      assert.equal(scene, root === bay ? river : room)
      calls.push([root.name, !!target])
    },
  }
  const warm = prepareWalk(renderer, {}, room, river, {prepare: () => calls.push('stock')}, {tier}, () => ready)
  return { warm, calls, renderer, setReady(v) { ready = v } }
}

test('idle preparation pauses for input and B1, restores the live target and runs only once', t => {
  const requests = new Set()
  t.mock.method(globalThis, 'setTimeout', callback => { requests.add(callback); return callback })
  t.mock.method(globalThis, 'clearTimeout', callback => requests.delete(callback))
  function step() {
    const [callback] = requests
    requests.delete(callback)
    callback({timeRemaining: () => 0})
  }
  for (const tier of [0,2]) {
    const {warm, calls, renderer, setReady} = fixture(tier)
    warm.schedule()
    warm.schedule()
    assert.equal(requests.size, 1)
    setReady(false)
    step()
    warm.schedule()
    assert.equal(requests.size, 0)
    assert.deepEqual(calls, [])
    setReady(true)
    warm.schedule()
    step()
    assert.deepEqual(calls, ['stock'])
    let disposed = 0
    const seen = new Set()
    const set = renderer.setRenderTarget
    renderer.setRenderTarget = target => {
      if (target && !seen.has(target)) {
        target.addEventListener('dispose', () => disposed++)
        seen.add(target)
      }
      set(target)
    }
    while (requests.size) {
      step()
      assert.equal(renderer.getRenderTarget(), null)
    }
    for (const name of ['Refrigerator','Vanity mirror','Bay']) {
      const paths = calls.slice(1).filter(c => c[0] === name).map(c => c[1]).sort()
      assert.deepEqual(paths, tier === 0 ? [false,true] : [true])
    }
    warm.schedule()
    assert.equal(requests.size, 0)
    assert.equal(disposed, 1)
  }
  const {warm} = fixture(0)
  warm.schedule()
  warm.dispose()
  assert.equal(requests.size, 0)
})
