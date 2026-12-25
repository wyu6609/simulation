import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Scene, Vector3 } from 'three'
import { layout } from '../src/entryLayout.js'
import { bed, bedroom, bedroomDesk, bedside } from '../src/bedroomLayout.js'
import { createCatReturn, tableSpots } from '../src/catReturn.js'
import { catPerches } from '../src/catPerches.js'
import { createCats } from '../src/cats.js'
import { hammockPost } from '../src/hammocks.js'
import { createInterior } from '../src/interior.js'
import { deskChair } from '../src/navigation.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

const scene = new Scene()
const homes = createCats(scene).cats.map(cat => cat.home)
const doors = [createPocket(), createBedroomPocket()]
const obstacles = [
  ...createInterior(scene, undefined, doors[0], undefined, doors[1]),
  hammockPost,
  { x: 0, z: 0.6, w: 2.1, d: 0.84 },
  deskChair,
]
const { place, table, route } = createCatReturn(obstacles, doors)

function trip(id, start, others = []) {
  const root = new Group()
  root.position.copy(start)
  const home = homes[id]
  return { root, p: root.position, home, tick: route(id, root, home, others) }
}

function clearFloor(p) {
  assert.ok(!obstacles.some(b => Math.abs(p.x - b.x) < b.w / 2 + 0.26 && Math.abs(p.z - b.z) < b.d / 2 + 0.26))
}

test('floor placement rejects furniture, door sweeps, outside, occupied and imminent landing spots', () => {
  for (const [x, z] of [
    [layout.landingRight - 0.2, layout.laundryZ], [layout.exitX, layout.exitWall + 0.1],
    [0, 0.7], [3.45, 2.93], [4.96, 5.89], [NaN, 1], [0, 5.35],
    [bedroom.right + 0.5, 1], [8, 5], [bed.x, bed.z], [bedroomDesk.x, bedroomDesk.z],
  ])
    assert.equal(place(x, z), null)
  assert.ok(place(layout.exitX, layout.laundryZ), 'a cat can land in the hall away from the doors')
  assert.equal(place(layout.landingLeft - 0.7, layout.closetZ), null, 'a folding door cannot strand a cat in the aisle')
  assert.ok(place(bed.x + bedside.offset, 2.96), 'the far bedroom aisle is inside the apartment')
  assert.equal(place(0.2, 2.8, [new Vector3(0, 0, 2.8)]), null)
  assert.ok(place(0.2, 2.8, [new Vector3(0, 1, 2.8)]))
  assert.equal(place(1.9, 1.19, [new Vector3(2.5, 0.72, 1.22)]), null)
  assert.equal(place(5.84, 6.23).y, 0.014)
})

test('all four cats can return from every room without cutting corners or snapping to a perch', () => {
  let count = 0
  for (let x = -3; x < bedroom.right; x += 0.57) for (let z = 0.3; z < layout.exitWall; z += 0.49) {
    const start = place(x, z)
    if (!start) continue
    for (const id of homes.keys()) {
      const { root, p, home, tick } = trip(id, start)
      const prev = start.clone(), rotation = root.quaternion.clone()
      let apex = 0, frame = 0
      for (; frame < 30 * 20; frame++) {
        const pose = tick(1 / 30)
        assert.ok(rotation.angleTo(root.quaternion) < 0.32)
        assert.ok(prev.distanceTo(p) < 0.19)
        prev.copy(p)
        rotation.copy(root.quaternion)
        apex = Math.max(apex, p.y)
        if (p.y < 0.1) clearFloor(p)
        if (pose.leap) {
          // Clear the desk edge and hammock rims, or the island lip.
          if (id === 0 && p.z < 1.02 && p.z > 0.84) assert.ok(p.y > 0.92)
          if (id === 1 && p.z > 4.738 && p.z < 4.96) assert.ok(p.y > 0.93)
          if (id === 3 && p.x < 1.3 && p.x > 1.06) assert.ok(p.y > 1.165 && p.z < 0.36)
        }
        if (pose.done) break
      }
      assert.ok(frame < 30 * 20)
      assert.deepEqual(p, home.position)
      assert.equal(root.rotation.y, home.yaw)
      assert.ok(id === 2 ? apex < 0.02 : apex > home.position.y + 0.22)
      count++
    }
  }
  assert.ok(count > 300)
})

test('multiple door closures pause the return on the room side until fully open', () => {
  for (const [i, start] of [place(5.85, 6.565), place(4.17, 1.73)].entries()) {
    const door = doors[i]
    const { p, tick } = trip(2, start)
    for (let cycle = 0; cycle < 3; cycle++) {
      assert.ok(door.toggle(undefined, p))
      let pose
      for (let n = 0; n < 100; n++) {
        door.update(0.05, undefined, p)
        pose = tick(0.05)
        assert.ok(p.x - door.obstacle.x > 0.45)
        clearFloor(p)
      }
      assert.ok(door.closed && pose.sit > 0.99)
      assert.ok(door.toggle())
      for (let n = 0; n < 7; n++) {
        door.update(0.05, undefined, p)
        tick(0.05)
      }
    }
    let crossed = false, done = false
    for (let n = 0; n < 400 && !done; n++) {
      door.update(0.05, undefined, p)
      done = tick(0.05).done
      if (Math.abs(p.x - door.obstacle.x) < 0.3) {
        assert.equal(door.toggle(undefined, p), false)
        crossed = true
      }
    }
    assert.ok(crossed && done)
  }
})

test('table drops keep clear of electronics, the sink, fruit and other cats', () => {
  for (const [x, z] of [[0, 0.82], [-0.39, 0.805], [-0.63, 0.65], [0.2, 5.3], [1, 5.45], [-0.81, 4.88]])
    assert.equal(table(x, z), null)
  for (const { top, landing } of tableSpots) {
    assert.deepEqual(table(top.x, top.z), top)
    assert.equal(table(top.x, top.z, [top]), null)
    assert.deepEqual(place(landing.x, landing.z), landing)
  }
  const others = homes.map(home => home.position)
  assert.ok(table(-0.89, 0.885, others))
  assert.ok(table(-0.82, 5.49, others))
  assert.ok(table(1.115, 4.965, others))
  assert.equal(table(-0.35, 4.98, others), null)
})

test('a perched cat rests, then jumps to a reserved landing before walking back', () => {
  for (const spot of [...tableSpots, ...catPerches]) for (const id of homes.keys()) {
    const { top, landing, via } = spot
    const { p, home, tick } = trip(id, top)
    for (let n = 0; n < 60; n++) {
      assert.equal(tick(1 / 30).sit, 1)
      assert.deepEqual(p, top)
    }
    let done = false, touched = false, stepped = !via
    const sameCounter = id === 1 && top.distanceTo(home.position) < 0.2
    const previous = p.clone()
    for (let n = 0; n < 900 && !done; n++) {
      const pose = tick(1 / 30)
      assert.ok(p.distanceTo(previous) < 0.22)
      previous.copy(p)
      if (sameCounter) assert.equal(p.y, top.y)
      if (via && p.equals(via)) stepped = true
      if (p.equals(landing)) touched = true
      if (pose.leap && !touched) assert.ok(tick.landing === landing || tick.landing === via)
      if (p.y < 0.1) clearFloor(p)
      done = pose.done
    }
    assert.ok(done && stepped && (touched || sameCounter))
    assert.deepEqual(p, home.position)
    assert.equal(tick.landing, null)
  }
})

test('petting pauses departure but never freezes an airborne cat', () => {
  const { top, landing } = tableSpots[0]
  const { tick, p } = trip(2, top)
  for (let n = 0; n < 100; n++) tick(0.05, 1)
  assert.deepEqual(p, top)
  let frame = 0
  while (!tick(0.05).leap) assert.ok(++frame < 100)
  assert.equal(tick.landing, landing)
  for (let n = 0; n < 30; n++) tick(0.05, 1)
  assert.deepEqual(p, landing)
  assert.equal(tick.landing, null)
  while (!tick(0.05).done) assert.ok(++frame < 300)
})

test('a narrow doorway allows a safe hop past a stopped cat', () => {
  const other = new Vector3(3.3, 0, 2.93)
  const { tick, p } = trip(0, place(4.19, 2.24), [other])
  let jumped = false, done = false
  for (let i = 0; i < 400 && !done; i++) {
    const pose = tick(0.05)
    if (pose.leap && p.x > 2.5) jumped = true
    assert.ok(p.distanceTo(other) > 0.38)
    if (p.x > 2.5) clearFloor(p)
    done = pose.done
  }
  assert.ok(jumped && done)
})

test('a visitor can jump down while the island cat is waiting below to come home', () => {
  const others = [[], []]
  const visitor = trip(0, table(-0.32, 4.97), others[0])
  const resident = trip(1, place(-0.02, 3.53), others[1])
  const pair = [visitor, resident]
  let done = false
  for (let i = 0; i < 400 && !done; i++) {
    done = true
    for (let j = 0; j < 2; j++) {
      const other = pair[1 - j]
      others[j].splice(0, others[j].length, other.p)
      if (other.tick.landing) others[j].push(other.tick.landing)
      if (!pair[j].tick(0.05).done) done = false
    }
    assert.ok(resident.p.distanceTo(visitor.p) > 0.38)
  }
  assert.ok(done)
})
