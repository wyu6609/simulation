import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Scene } from 'three'
import { createInterior } from '../src/interior.js'
import { bathroomDoorX, bedroomDoorX, createBedroomPocket, createPocket } from '../src/pocket.js'
import { movePlayer, walkSpeed } from '../src/navigation.js'

const foyer = { x: 4.4, z: 5.95 }
const bath = { x: 5.5, z: 5.95 }
const threshold = { x: bathroomDoorX, z: 5.95 }

test('the bedroom door retracts behind the cat pole and blocks both directions only on command', () => {
  const scene = new Scene()
  const bathDoor = createPocket()
  const door = createBedroomPocket()
  const walls = createInterior(scene, undefined, bathDoor, undefined, door)
  const panel = scene.getObjectByName('Bedroom door')
  assert.ok(walls.includes(door.obstacle) && walls.includes(bathDoor.obstacle))
  assert.ok(door.open && door.offset === 0)
  for (const side of [-1, 1]) {
    const player = { x: bedroomDoorX + side * 0.55, z: 2.96, yaw: side * Math.PI / 2, pitch: 0 }
    assert.ok(door.nearby(player))
    assert.ok(!door.nearby({ ...player, yaw: -player.yaw }))
    assert.ok(door.toggle(player))
    for (let i = 0; i < 45; i++) {
      door.update(1 / 60, player)
      panel.position.z = door.offset
      const bounds = new Box3().setFromObject(panel)
      assert.ok(Math.abs(bounds.max.z - door.edge) < 1e-6)
      assert.ok(Math.abs(bounds.min.z - (door.obstacle.z - door.obstacle.d / 2)) < 1e-6)
      assert.ok(Math.abs(bounds.max.z - (door.obstacle.z + door.obstacle.d / 2)) < 1e-6)
      assert.ok(bounds.min.x > bedroomDoorX - 0.034 && bounds.max.x < bedroomDoorX + 0.034)
    }
    assert.ok(door.closed && door.edge === 3.55)
    movePlayer(player, -side, 0, walls)
    assert.ok(Math.abs(player.x - (bedroomDoorX + side * 0.25)) < 1e-8)
    door.update(60, player)
    assert.ok(door.closed && door.nearby(player))
    assert.ok(door.toggle(player))
    door.update(0, player, undefined, true)
    assert.ok(door.open && door.edge === 2.382)
    movePlayer(player, -side * 0.6, 0, walls)
    assert.ok(Math.abs(player.x - (bedroomDoorX - side * 0.35)) < 1e-8)
    assert.ok(bathDoor.open && bathDoor.offset === 0)
  }
})

test('crossing the bedroom threshold cancels a close without starting a new cycle', () => {
  const crossing = { x: bedroomDoorX, z: 3.05 }
  for (const [player, cat] of [[crossing, null], [null, crossing]]) {
    const door = createBedroomPocket()
    assert.ok(!door.toggle(player, cat))
    assert.ok(door.toggle())
    door.update(0.2)
    assert.ok(door.offset > 0)
    door.update(0.05, player, cat)
    assert.ok(door.open)
    door.update(1)
    for (let i = 0; i < 10; i++) {
      door.update(2, crossing)
      door.update(2, undefined, crossing)
      door.update(2)
      assert.equal(door.offset, 0)
    }
  }
})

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

test('a player looking down at Loki can let her through without turning away from her', () => {
  for (const door of [createBedroomPocket(), createPocket()]) {
    door.toggle()
    door.update(0, null, null, true)
    const z = door.edge + (door.offset < 0 ? 0.46 : -0.56)
    for (const side of [-1, 1]) {
      const player = { x: door.obstacle.x + side, z, yaw: side * Math.PI / 2, pitch: -1.11 }
      const cat = { x: door.obstacle.x + side * 0.315, z }
      assert.ok(door.nearby(player, cat))
      assert.ok(!door.nearby(player))
      assert.ok(!door.nearby({ ...player, yaw: -player.yaw }, cat))
    }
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
