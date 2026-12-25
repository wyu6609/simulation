import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createInterior } from '../src/interior.js'
import { poleLanding, windowHammock } from '../src/catPole.js'
import { hammockPost } from '../src/hammocks.js'
import { deskChair } from '../src/navigation.js'
import { createRoamer, treeLandings, treeTops } from '../src/roaming.js'
import { bathroomDoorX, bedroomDoorX, createBedroomPocket, createPocket } from '../src/pocket.js'

function roamer(random, pocket, bedroomPocket) {
  const root = new THREE.Group()
  const shadow = new THREE.Mesh()
  root.scale.setScalar(0.942)
  root.add(shadow)
  const move = createRoamer(shadow, random, pocket, bedroomPocket)
  move(root, 0)
  return { root, shadow, tick: (dt, pet, others) => move(root, dt, pet, others), reset: move.reset }
}

test('returning to the lounge resets a jump or scratch without replacing the shadow', () => {
  const bedroom = createBedroomPocket()
  bedroom.toggle()
  bedroom.update(1)
  let draws = 0
  const { root, shadow, tick, reset } = roamer(() => { draws++; return 0.8 }, null, bedroom)
  const material = shadow.material
  const reference = roamer(() => 0.25)
  for (const action of ['leap', 'scratch']) {
    let frames = 0
    while (tick(1 / 30)[action] < 0.8) assert.ok(++frames < 50 * 30)
    draws = 0
    reset()
    const pose = tick(0)
    assert.ok(draws > 0)
    assert.deepEqual(root.position.toArray(), [-0.87, 0, 2.76])
    assert.ok(root.quaternion.angleTo(reference.root.quaternion) < 1e-6)
    assert.equal(pose.walk, 1)
    assert.equal(pose.leap + pose.scratch + pose.phase + pose.sit, 0)
    assert.ok(!pose.thanks && shadow.visible && shadow.material === material)
  }
})

test('Loki yields on approach and resumes when the other cat steps aside or is picked up', () => {
  for (const exit of ['side', 'up', 'behind']) {
    const { root, tick } = roamer(() => 0.25)
    const other = new THREE.Vector3(-1.48, exit === 'up' ? 0.3 : 0, 2.18)
    const others = [other]
    let pose
    for (let n = 0; n < 90; n++) {
      pose = tick(1 / 30, 0, others)
      assert.ok(root.position.distanceTo(other) > 0.48)
    }
    assert.ok(pose.sit > 0.99)
    const before = root.position.clone()
    if (exit === 'side') other.x -= 0.9
    if (exit === 'up') other.y = 0.91
    if (exit === 'behind') other.set(-0.87, 0, 2.76)
    for (let n = 0; n < 30; n++) tick(1 / 30, 0, others)
    assert.ok(root.position.distanceTo(before) > 0.4)
  }
})

test('Loki checks the landing spot before descending but never freezes mid-jump', () => {
  const { root, tick } = roamer(() => 0.25)
  const others = []
  for (let i = 0; i < 15 * 30; i++) {
    if (root.position.y > 0.35 && others.length === 0) others.push(new THREE.Vector3(-1.77, 0, 0.58))
    tick(1 / 30, 0, others)
  }
  assert.equal(root.position.y, 1.413)
  others[0].y = 0.98
  for (let i = 0; i < 3 * 30; i++) tick(1 / 30, 0, others)
  assert.ok(root.position.y < 0.1)
})

test('Loki waits clear of the tree until the occupant has jumped down and left', () => {
  for (const [index, top] of [...treeTops, windowHammock].entries()) {
    const { root, tick } = roamer(() => index === 1 ? 0.8 : 0.25)
    const { x, z } = treeLandings[Math.min(index, 2)]
    const others = [top]
    for (let i = 0; i < 30 * 30; i++) {
      tick(1 / 30, 0, others)
      assert.ok(Math.hypot(root.position.x - x, root.position.z - z) > 1.2)
    }
    others.length = 0
    let reached = false
    for (let i = 0; i < 15 * 30; i++) {
      tick(1 / 30, 0, others)
      reached ||= root.position.distanceTo(top) < 0.001
    }
    assert.ok(reached)
  }
})

test('Loki leaves an occupied doorway clear until the returning cat has stepped aside', () => {
  for (const [x, z] of [[bedroomDoorX, 2.9], [bathroomDoorX, 5.95]]) {
    const { root, tick } = roamer(() => 0.25, createPocket(), createBedroomPocket())
    const other = new THREE.Vector3(x, 0, z)
    const cats = [root.position, other]
    let stopped, crossed = false
    for (let i = 0; i < 100 * 20; i++) {
      const pose = tick(1 / 20, 0, cats)
      if (pose.sit > 0.99 && root.position.distanceTo(other) < 1.4) stopped ??= i
      if (i === stopped + 80) {
        assert.ok(root.position.x < x - 0.88)
        other.z += 0.66
      }
      if (i > stopped + 80 && root.position.x > x + 0.45) {
        crossed = true
        break
      }
    }
    assert.ok(crossed)
  }
})

test('Loki asks at both closed panels and resumes her rounds if ignored', () => {
  const bath = createPocket(), bedroom = createBedroomPocket()
  for (const door of [bath, bedroom]) {
    door.toggle()
    door.update(1)
  }
  const { root, tick } = roamer(() => 0.25, bath, bedroom)
  const bursts = []
  let scratching = false
  for (let i = 0; i < 104 * 30; i++) {
    const pose = tick(1 / 30)
    assert.ok(!pose.thanks)
    if (pose.scratch > 0) {
      const { x, z } = root.position
      const door = z < 4 ? bedroom : bath
      assert.equal(x, door.obstacle.x - 0.315)
      assert.ok(Math.abs(z - (door === bedroom ? 2.9 : 5.95)) < 0.16)
      assert.ok(Math.sin(root.rotation.y) > 0.999)
      assert.equal(pose.sit, 1)
      assert.equal(pose.walk, 0)
      if (!scratching) bursts.push(door)
    }
    scratching = pose.scratch > 0
  }
  assert.deepEqual(bursts, [bedroom, bath])
  assert.ok(bath.closed && bedroom.closed)
})

test('opening during a scratch or the quiet wait gives one heart and lets Loki in', () => {
  for (const room of ['bedroom', 'bath']) {
    for (const delay of [1, 5]) {
      const bath = createPocket(), bedroom = createBedroomPocket()
      const door = room === 'bedroom' ? bedroom : bath
      door.toggle()
      door.update(1)
      const { root, tick } = roamer(() => 0.25, bath, bedroom)
      let start, hearts = 0, entered = false
      for (let i = 0; i < 100 * 30; i++) {
        door.update(1 / 30, null, root.position, delay === 1)
        const pose = tick(1 / 30)
        if (pose.scratch === 1) start ??= i
        if (i === start + delay * 30) {
          assert.equal(pose.scratch, delay === 1 ? 1 : 0)
          assert.ok(door.toggle(null, root.position))
        }
        if (pose.thanks) hearts++
        if (start && root.position.x > door.obstacle.x + 0.45) {
          entered = true
          break
        }
      }
      assert.ok(entered)
      assert.equal(hearts, 1)
    }
  }
})

test('a closed bedroom keeps Loki in the lounge without blocking visits to the kitchen and bath', () => {
  for (const seed of [0.25, 0.8]) {
    const bedroom = createBedroomPocket()
    bedroom.toggle()
    bedroom.update(1)
    const { root, tick } = roamer(() => seed, createPocket(), bedroom)
    const visits = new Set()
    for (let frame = 0; frame < 120 * 20; frame++) {
      tick(1 / 20)
      const { x, z } = root.position
      if (z < 4.29) assert.ok(x <= bedroomDoorX - 0.315)
      if (z > 6 && x < -1.7) visits.add('kitchen')
      if (z > 6 && x > 5.4) visits.add('bath')
      if (visits.size >= 2 && z < 3.6 && x < 0) visits.add('lounge')
    }
    assert.deepEqual(visits, new Set(['kitchen', 'bath', 'lounge']))
    assert.ok(bedroom.closed)
  }
})

test('Loki waits on either side of a bedroom door closed mid-route until a manual reopen', () => {
  for (const side of [-1, 1]) {
    for (const dt of [0.085, 1 / 60]) {
      const door = createBedroomPocket()
      const { root, tick } = roamer(() => 0.25, createPocket(), door)
      let entered = false, waited = 0, crossed = false
      for (let frame = 0; frame < 65 / dt; frame++) {
        const { x, z } = root.position
        if (x > 4 && z < 2.2) entered = true
        const approaching = side < 0 ? x > 2.54 : entered && x < 4.13
        if (!waited && approaching && z > 2.45 && z < 3.2) assert.ok(door.toggle(null, root.position))
        door.update(dt, null, root.position)
        const pose = tick(dt)
        const clearance = (root.position.x - bedroomDoorX) * side
        if (!door.open) {
          waited += dt
          assert.ok(clearance >= (door.closed ? 0.3149 : 0.35))
          if (waited > 6) {
            assert.ok(pose.sit > 0.99 && door.closed)
            door.toggle()
          }
        } else if (waited && clearance < -0.4) {
          crossed = true
          break
        }
      }
      assert.ok(crossed)
    }
  }
})

test('a shut bathroom door diverts Loki through the foyer without interrupting her rounds', () => {
  for (const seed of [0.25, 0.8]) {
    const door = createPocket()
    door.toggle()
    door.update(1)
    const { root, tick } = roamer(() => seed, door)
    let passed = false, returned = false
    for (let frame = 0; frame < 120 * 20; frame++) {
      tick(1 / 20)
      const { x, z } = root.position
      if (z > 5.4) {
        assert.ok(x <= bathroomDoorX - 0.315)
        if (x > 4.1) passed = true
      }
      if (passed && z < 3.6 && x < 0) returned = true
    }
    assert.ok(returned && !door.open)
  }
})

test('closing mid-route leaves Loki clear of the panel in both directions', () => {
  for (const side of [-1, 1]) {
    for (const dt of [0.085, 1 / 60]) {
      const door = createPocket()
      const { root, tick } = roamer(() => 0.25, door)
      let entered = false, paused = 0, crossed = false
      for (let frame = 0; frame < 110 / dt; frame++) {
        const { x, z } = root.position
        if (side === 1 && z > 6.6 && x > 5.7) entered = true
        if (!paused && z > 5.5 && z < 6.4 && (side < 0 ? x > 3.97 : entered && x < 5.77))
          if (door.toggle(undefined, root.position)) paused = 1
        door.update(dt, undefined, root.position)
        const pose = tick(dt)
        if (!paused) continue
        if (!door.open) {
          paused += dt
          assert.ok((root.position.x - bathroomDoorX) * side >= (door.closed ? 0.3149 : 0.35))
          if (paused > 6) {
            assert.ok(pose.sit > 0.99)
            door.toggle()
          }
        } else if ((root.position.x - bathroomDoorX) * side < -0.4) {
          crossed = true
          break
        }
      }
      assert.ok(crossed)
    }
  }
})

test('Loki clears the furniture, visits each room and lands on all three trees and the glass hammock', () => {
  const scene = new THREE.Scene()
  const obstacles = [
    ...createInterior(scene),
    hammockPost,
    { x: 0, z: 0.6, w: 2.1, d: 0.84 },
    deskChair,
  ]
  const down = new THREE.Raycaster()
  down.ray.direction.set(0, -1, 0)

  // Exercise both tree orders and both directions around the kitchen island.
  for (const first of [0.25, 0.8]) {
    for (const rest of [0.25, 0.8]) {
      let calls = 0
      const { root, tick } = roamer(() => (calls++ === 0 ? first : rest))
      const visits = new Set()
      const landings = []
      const before = root.position.clone()
      const facing = root.quaternion.clone()
      let scurried = false
      for (let frame = 0; frame < 90 * 30; frame++) {
        const { leap, sit, scurry } = tick(1 / 30)
        const { x, y, z } = root.position
        const stride = Math.hypot(x - before.x, z - before.z)
        assert.ok(stride < 0.1 && Math.abs(y - before.y) < 0.22, 'continuous movement')
        assert.ok(facing.angleTo(root.quaternion) < 0.32, 'smooth turns')
        if (scurry > 0.8 && stride * 30 > 1.6) scurried = true
        before.copy(root.position)
        facing.copy(root.quaternion)

        if (y < 0.1) {
          for (const box of obstacles) {
            const dx = Math.abs(x - box.x) - box.w / 2
            const dz = Math.abs(z - box.z) - box.d / 2
            assert.ok(dx > 0.26 || dz > 0.26, 'no wall or furniture intersects the cat')
          }
          if (x > 4 && z < 2.2) visits.add('bedroom')
          if (x < -1.7 && z > 6) visits.add('kitchen')
          if (x > 3.7 && x < 4.7 && z > 5) visits.add('foyer')
          if (x > 5.4 && z > 6) {
            assert.equal(y, 0.014, 'paws rest on the bathroom tile')
            visits.add('bath')
          }
        }
        if (x < -2.55) {
          const tree = z < 1 ? 'window' : 'kitchen side'
          const top = tree === 'window' ? 1.413 : 1.689
          assert.ok(y >= top - 1e-6, 'clears the rim on ascent and descent')
          if (sit === 1 && !leap && !visits.has(tree)) {
            down.ray.origin.set(x, 2.5, z)
            const [hit] = down.intersectObject(scene.getObjectByName('Apartment'))
            assert.ok(Math.abs(hit.point.y - y) < 1e-5, 'paws rest on the rendered cushion')
            visits.add(tree)
          }
        }
        if (x > 2.4 && z < 1.5 && y > 0.1) {
          if (Math.hypot(x - poleLanding.x, z - poleLanding.z) < 0.225)
            assert.ok(y >= poleLanding.y - 1e-6, 'clears the pole cushion')
          if (Math.abs(z - 0.526) < 0.055) assert.ok(y > 1.407, 'clears the front rail on both jumps')
          if (leap) continue
          const perch = z < 0.6 ? windowHammock : poleLanding
          if (landings.at(-1) !== perch) {
            assert.ok(root.position.distanceTo(perch) < 1e-6)
            down.ray.origin.set(x, y + 0.04, z)
            const [hit] = down.intersectObject(scene.getObjectByName('Apartment'))
            assert.ok(hit && Math.abs(hit.point.y - y) < 1e-5, 'lands on the rendered perch')
            landings.push(perch)
          }
          if (sit === 1 && !visits.has(perch)) {
            if (perch === windowHammock) assert.ok(Math.cos(root.rotation.y) < -0.99, 'looks out the window')
            visits.add(perch)
          }
        }
      }
      assert.deepEqual(landings.slice(0, 3), [poleLanding, windowHammock, poleLanding])
      assert.deepEqual(visits, new Set([
        'bedroom', 'kitchen', 'foyer', 'bath', 'window', 'kitchen side', poleLanding, windowHammock,
      ]))
      assert.equal(scurried, rest < 0.5)
    }
  }
})

test('Loki bends on the ground before launch and absorbs each landing independently of frame rate', () => {
  for (const fps of [20, 30, 60]) {
    const { root, tick } = roamer(() => 0.25)
    let takeoff = 0, landing = 0
    for (let i = 0; i < 6 * fps; i++) {
      const { bend, leap } = tick(1 / fps)
      if (leap) assert.equal(bend, 0)
      else if (root.position.y === 0) takeoff = Math.max(takeoff, bend)
      else landing = Math.max(landing, bend)
    }
    assert.ok(takeoff > 0.8 && landing > 0.5)
  }
})

test('a pet pauses a walk but lets a jump finish before holding the perch', () => {
  const { root, shadow, tick } = roamer(() => 0.25)
  tick(0.6)
  const before = root.position.clone()
  assert.equal(tick(1, 1).sit, 1)
  assert.ok(root.position.equals(before))
  for (let frame = 0; frame < 6 * 60; frame++) {
    if (tick(1 / 60).leap > 0.5) break
  }
  assert.equal(shadow.visible, false)
  for (let i = 0; i < 60; i++) tick(1 / 60, 1)
  assert.equal(shadow.visible, true)
  assert.ok(Math.abs(root.position.y - 1.413) < 1e-6)
  tick(8)
  assert.ok(root.position.y < 0.1, 'resumes roaming')
})

test('a midair pet eases into sitting after landing without an instant leg fold', () => {
  for (const hz of [20, 30, 60]) {
    const { root, tick } = roamer(() => 0.25)
    let touched = false, landed = false, previous = 0
    for (let i = 0; i < hz * 8; i++) {
      const pose = tick(1 / hz, touched ? 1 : 0)
      if (pose.leap > 0.5) touched = true
      if (!touched) continue
      assert.equal(pose.stretch, 0)
      if (pose.leap) continue
      if (!landed) assert.ok(pose.sit < 0.16)
      assert.ok(Math.abs(pose.sit - previous) < 6.4 / hz)
      previous = pose.sit
      landed = true
    }
    assert.ok(landed && previous === 1)
    assert.ok(Math.abs(root.position.y - 1.413) < 1e-6)
  }
})
