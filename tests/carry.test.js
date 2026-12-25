import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene } from 'three'
import { createCarry } from '../src/carry.js'
import { tableSpots } from '../src/catReturn.js'
import { createCats } from '../src/cats.js'
import { deskHammocks } from '../src/catPerches.js'
import { windowHammock } from '../src/catPole.js'
import { hammockPost } from '../src/hammocks.js'
import { createInterior } from '../src/interior.js'
import { deskChair } from '../src/navigation.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

const doors = [createPocket(), createBedroomPocket()]
const obstacles = [
  ...createInterior(new Scene(), undefined, doors[0], undefined, doors[1]),
  hammockPost,
  { x: 0, z: 0.6, w: 2.1, d: 0.84 },
  deskChair,
]

function setup(aspect) {
  const pets = createCats(new Scene(), () => 0.8, ...doors)
  const calls = []
  const carry = createCarry(new PerspectiveCamera(58, aspect), pets.cats, obstacles, doors, {
    meow(cat) { calls.push(cat?.name ?? null) },
  })
  let time = 0
  function tick(player) {
    carry.update(1 / 30, player)
    pets.update(time += 1 / 30, 1 / 30, player)
  }
  return { cats: pets.cats, carry, calls, tick }
}

function aim({ x, z }, target, offset = 0) {
  const y = 1.62
  const yaw = Math.atan2(x - target.x, z - target.z)
  const pitch = Math.atan2(target.y + offset - y, Math.hypot(x - target.x, z - target.z))
  return { x, y, z, yaw, pitch }
}

const trips = [
  { name: 'Ninja', x: 0.69, z: 1.85, surface: tableSpots[0], label: 'On desk' },
  { name: 'Snowball', x: -0.2, z: 3.79, surface: tableSpots[3], label: 'On island' },
  { name: 'Loki', x: -0.87, z: 3.72, surface: tableSpots[1], label: 'On island' },
  { name: 'Shadow', x: 1.76, z: 0.73, surface: tableSpots[2], label: 'On island' },
]

for (const [device, aspect] of [['desktop', 16 / 9], ['phone', 390 / 844]]) {
  test(device + ' returns both hammock cats directly to the fabric and rejects occupied beds', () => {
    for (const [i, id] of [[0, 0], [1, 3]]) {
      const { cats, carry, tick } = setup(aspect)
      const cat = cats[id]
      const pickup = aim(trips[id], cat.root.position, 0.155)
      assert.ok(carry.pickUp(pickup, carry.nearby(pickup)))
      const occupied = aim(trips[i ? 0 : 3], deskHammocks[1 - i].top)
      for (let frame = 0; frame < 20; frame++) tick(occupied)
      assert.ok(!carry.canPlace && !carry.putDown(occupied))
      const player = aim(trips[id], deskHammocks[i].top)
      tick(player)
      assert.equal(carry.action, 'In hammock')
      assert.ok(carry.putDown(player))
      for (let frame = 0; frame < 36; frame++) tick(player)
      assert.ok(cat.canCarry && cat.root.position.equals(cat.home.position))
      assert.equal(cat.root.rotation.y, cat.home.yaw)
    }
  })

  test(device + ' accepts window hammock drops from beside the pole', () => {
    const { cats, carry, tick } = setup(aspect)
    const pickup = aim(trips[0], cats[0].root.position, 0.155)
    assert.ok(carry.pickUp(pickup, carry.nearby(pickup)))
    const player = aim({ x: 2.15, z: 1.04 }, windowHammock)
    for (let frame = 0; frame < 20; frame++) tick(player)
    assert.equal(carry.action, 'In hammock')
    assert.ok(carry.putDown(player))
    for (let frame = 0; frame < 36; frame++) tick(player)
    assert.ok(cats[0].root.position.distanceTo(windowHammock) < 0.02)
  })

  test(device + ' targets each cat by name, meows once, lands on the chosen surface and returns', () => {
    for (const trip of trips) {
      const { cats, carry, calls, tick } = setup(aspect)
      const cat = cats.find(c => c.name === trip.name)
      const player = aim(trip, cat.root.position, 0.155)
      const prompt = carry.nearby(player)
      assert.equal(prompt?.label, 'Pick up ' + trip.name)
      assert.equal(prompt.cat, cat)
      assert.equal(carry.pickUp({ ...player, yaw: player.yaw + Math.PI }, prompt), false)
      assert.ok(carry.pickUp(player, prompt))
      assert.equal(carry.nearby(player), null)
      assert.ok(carry.busy && !carry.putDown(player))
      for (let i = 0; i < 12; i++) tick(player)
      assert.deepEqual(calls, [])
      for (let i = 0; i < 10; i++) tick(player)
      assert.deepEqual(calls, [trip.name])
      assert.ok(!carry.busy && carry.cat === cat && cat.held)

      // Facing the couch back from close range gives neither a floor
      // landing nor a cushion in the crosshairs. Keep holding the cat.
      const blocked = { x: -2.23, y: 1.62, z: 2.32, yaw: Math.PI / 2, pitch: 0 }
      tick(blocked)
      assert.ok(!carry.canPlace && !carry.putDown(blocked) && cat.held)
      const { top, landing } = trip.surface
      const target = aim(trip.name === 'Snowball' ? trip : landing, top)
      tick(target)
      assert.equal(carry.action, trip.label)
      assert.ok(carry.canPlace && !carry.putDown(blocked), 'revalidate the target on release')
      assert.ok(carry.putDown(target))
      assert.deepEqual(calls, [trip.name, null])
      for (let i = 0; i < 45 && cat.held; i++) tick(target)
      assert.equal(carry.cat, null)
      assert.ok(cat.returning && !cat.canCarry && cat.root.position.equals(top))
      for (let i = 0; i < 540 && cat.returning; i++) tick(target)
      assert.ok(cat.canCarry && cat.root.position.equals(cat.home.position))
      assert.equal(carry.nearby(player)?.cat, cat)
    }
  })
}

test('portrait keeps the prompt when a focused floor cat drifts a little off center', () => {
  const { carry } = setup(390 / 844)
  const center = { x: -0.87, y: 1.62, z: 3.72, yaw: 0, pitch: -1 }
  const side = { ...center, x: -1.36 }
  assert.equal(carry.nearby(side), null)
  const prompt = carry.nearby(center)
  assert.equal(prompt?.label, 'Pick up Loki')
  assert.equal(carry.nearby(side), prompt)
  assert.equal(carry.nearby({ ...side, pitch: 0 }), null)
  assert.equal(carry.nearby(side), null)
})

test('validating a different clear floor spot leaves the displayed drop target intact', () => {
  const { cats, carry, tick } = setup(390 / 844)
  const pickup = aim(trips[0], cats[0].root.position, 0.155)
  assert.ok(carry.pickUp(pickup, carry.nearby(pickup)))
  const first = { x: 0, y: 1.62, z: 2.7, yaw: Math.PI, pitch: -1.1 }
  const second = { ...first, yaw: -Math.PI / 2 }
  for (let i = 0; i < 20; i++) tick(first)
  assert.equal(carry.action, 'Put down')
  assert.ok(!carry.putDown(second))
  tick(second)
  assert.equal(carry.action, 'Put down')
  assert.ok(!carry.putDown(first))
  assert.ok(carry.putDown(second))
})
