import assert from 'node:assert/strict'
import test from 'node:test'
import { bathroomDoorX, createPocket } from '../src/pocket.js'
import { movePlayer, walkSpeed } from '../src/navigation.js'

const foyer = { x: 4.4, z: 5.95 }
const bath = { x: 5.5, z: 5.95 }
const threshold = { x: bathroomDoorX, z: 5.95 }

test('bathroom panel stays parked until commanded and blocks from either side when closed', () => {
  for (const side of [foyer, bath]) {
    const player = { ...side }
    const door = createPocket()
    const obstacles = [door.obstacle]
    const sign = Math.sign(threshold.x - side.x)
    door.update(20, threshold, threshold)
    assert.equal(door.offset, 0)
    assert.ok(door.toggle(player))
    for (let i = 0; i < 60; i++) {
      const before = door.offset
      door.update(1 / 60, player)
      assert.ok(door.offset <= before)
      const edge = obstacles[0].z - obstacles[0].d / 2
      assert.ok(Math.abs(edge - 6.4075 - door.offset) < 1e-8)
    }
    assert.equal(door.offset, -0.9375)
    movePlayer(player, 1.1 * sign, 0, obstacles)
    assert.ok(Math.abs(player.x - (bathroomDoorX - 0.26 * sign)) < 1e-8)
    door.update(20, player, threshold)
    assert.equal(door.open, false)
    assert.ok(door.toggle(player, threshold))
    door.update(0, player, threshold, true)
    movePlayer(player, sign * 0.52, 0, obstacles)
    assert.ok(Math.abs(player.x - (bathroomDoorX + 0.26 * sign)) < 1e-8)
  }
})

test('a person in the threshold or a cat approaching either side prevents a close', () => {
  const door = createPocket()
  assert.equal(door.canToggle(threshold), false)
  assert.equal(door.toggle(threshold), false)
  for (const x of [4.52, 5.4]) assert.equal(door.toggle(foyer, { x, z: 5.96 }), false)
  assert.equal(door.open, true)
  assert.ok(door.toggle(foyer, bath))
  door.update(0, foyer, { x: 4.52, z: 5.96 }, true)
  assert.equal(door.offset, -0.9375)
})

test('a crossing during the slide reverses it once and leaves the passage open', () => {
  for (const [player, cat] of [[threshold, null], [foyer, threshold]]) {
    const door = createPocket()
    door.toggle(foyer)
    door.update(0.15, foyer)
    assert.ok(door.offset < 0 && door.offset > -0.2)
    door.update(0.05, player, cat)
    assert.ok(door.open)
    door.update(1, foyer)
    door.update(60, bath)
    assert.equal(door.offset, 0)
  }
})

test('walking through during an early close never pushes the player sideways or traps them', () => {
  for (const hz of [15, 30, 60, 120]) {
    for (const side of [foyer, bath]) {
      const player = { ...side }
      const door = createPocket()
      const sign = Math.sign(threshold.x - side.x)
      const obstacles = [door.obstacle]
      door.toggle(player)
      for (let i = 0; i < hz; i++) {
        movePlayer(player, sign * walkSpeed / hz, 0, obstacles)
        door.update(1 / hz, player)
        assert.equal(player.z, side.z)
        assert.ok(Math.abs(player.x - side.x - sign * walkSpeed * (i + 1) / hz) < 1e-8)
      }
      assert.equal(door.offset, 0)
    }
  }
})

test('approaching after the panel blocks the path requires a manual reopen', () => {
  const player = { ...foyer }
  const door = createPocket()
  door.toggle(player)
  door.update(0.4, player)
  for (let i = 0; i < 60; i++) {
    movePlayer(player, walkSpeed / 60, 0, [door.obstacle])
    door.update(1 / 60, player)
  }
  assert.equal(door.open, false)
  assert.ok(Math.abs(player.x - 4.7) < 1e-8)
  assert.equal(player.z, foyer.z)
  assert.ok(door.toggle(player))
  door.update(1, player)
  movePlayer(player, 1, 0, [door.obstacle])
  assert.ok(player.x > bath.x)
})
