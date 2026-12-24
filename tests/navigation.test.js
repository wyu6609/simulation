import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createBedroomDoor, createInterior } from '../src/interior.js'
import { atCouch, atFrontDoor, movePlayer, nearbyRest, restSpots } from '../src/navigation.js'
import { hammockPost } from '../src/hammocks.js'

const obstacles = [
  ...createInterior(new THREE.Scene()),
  hammockPost,
  { x: 0, z: 0.6, w: 2.1, d: 0.84 }, // standing desk
  { x: 0, z: 1.395, w: 0.6, d: 0.58 }, // chair
]
const spawn = () => ({ x: 0.76, z: 2.02 })
const radius = 0.2

function at(player, x, z, label) {
  const error = Math.hypot(player.x - x, player.z - z)
  assert.ok(error < 1e-5, `${label}: expected (${x}, ${z}), got (${player.x}, ${player.z})`)
}

function walk(player, dx, dz, steps) {
  for (let i = 0; i < steps; i++) movePlayer(player, dx / steps, dz / steps, obstacles)
}

function followRoute(route) {
  const player = spawn()
  for (const [x, z] of route) {
    const dx = x - player.x,
      dz = z - player.z
    walk(player, dx, dz, Math.ceil(Math.hypot(dx, dz) / 0.03))
    at(player, x, z, 'walking route')
  }
}

test('the living room, bedroom and both kitchen aisles connect to the chair', () => {
  followRoute([
    [0.76, 2.9],
    [4.12, 2.9],
    [4.12, 3.88], // through bedroom doorway
    [4.12, 2.9],
    [1.88, 2.9],
    [1.88, 6.28], // around the island
    [-1.88, 6.28],
    [-1.88, 2.9], // return past the couch
    [0.76, 2.9],
    [0.76, 2.02],
  ])
})

test('the bedroom window corner is clear', () => {
  followRoute([[0.76, 2.9], [4.161, 2.9], [4.161, 0.572], [4.161, 0.26]])
})

test('the couch action only appears near the cushions and facing the seat', () => {
  const player = { ...spawn(), yaw: Math.PI / 2 }
  assert.equal(atCouch(player), false)
  walk(player, -3, 0, 60)
  assert.equal(atCouch(player), true)
  assert.equal(atCouch({ ...player, yaw: 0 }), false)
  assert.equal(atCouch({ ...player, yaw: -Math.PI / 2 }), false)
  assert.equal(atCouch({ ...player, z: 1.1 }), false)
  assert.equal(atCouch({ ...player, z: 3.75 }), false)
})

test('rest prompts follow the furniture in front of the player, including both sides of the bed', () => {
  for (const [spot, x, z, yaw] of [
    [restSpots.couch, -1.8, 2.3, Math.PI / 2],
    [restSpots.stool, 0.81, 3.82, Math.PI],
    [restSpots.toilet, 5.52, 6.87, -Math.PI / 2],
    [restSpots.bed, 4.12, 2.9, -Math.PI / 2],
    [restSpots.bed, 5.45, 1.12, Math.PI],
    [restSpots.bed, 5.45, 3.75, 0],
  ]) {
    assert.equal(nearbyRest({ x, z, yaw }), spot, spot.id)
    assert.equal(nearbyRest({ x, z, yaw: yaw + Math.PI }), null, spot.id)
  }
})

test('rest prompts exclude occupied seats, distant furniture and other rooms', () => {
  for (const [x, z, yaw] of [
    [-0.806, 3.8, Math.PI], // occupied stool
    [0.81, 2.65, Math.PI], // too far from the free stool
    [0.81, 6.05, 0], // behind the island
    [3.18, 1.88, -Math.PI / 2], // bedroom partition
    [3.65, 2.92, -Math.PI / 2], // still in the pocket door's path
    [5.45, 4.61, 0], // opposite side of the bedroom wall
    [4.25, 6.87, -Math.PI / 2], // foyer beside the bathroom
  ]) assert.equal(nearbyRest({ x, z, yaw }), null, `at (${x}, ${z})`)
})

test('the bedroom door slides behind the cat pole and clears a crossing in both directions', () => {
  const door = createBedroomDoor(new THREE.Scene())
  const player = { x: 1.9, z: 2.9 }
  const walls = [...obstacles, door.obstacle]
  const resting = door.mesh.position.z
  door.toggle(player)
  for (let i = 0; i < 12; i++) door.update(1 / 15, player, [], false)
  assert.ok(door.mesh.position.z > 3.5)
  const probe = { ...player }
  movePlayer(probe, 2, 0, walls)
  at(probe, 3.45 - radius - 0.03, 2.9, 'closed door')
  for (const sign of [1, -1]) {
    for (let i = 0; i < 36; i++) {
      door.update(1 / 30, player, [], false)
      movePlayer(player, sign * 0.07, 0, walls)
      const front = door.obstacle.z + door.obstacle.d / 2
      assert.ok(Math.abs(front - door.mesh.position.z) < 1e-6)
      if (Math.abs(player.x - 3.45) < 0.12) {
        assert.ok(front < 2.4, 'panel and brass pull retract toward the cat pole')
        door.toggle(player)
      }
    }
    at(player, sign > 0 ? 4.42 : 1.9, 2.9, 'walking through the door')
    if (sign > 0) {
      door.toggle(player)
      door.update(0.1, player, [], true)
      assert.ok(door.mesh.position.z > 3.5, 'can close the door from inside the bedroom')
    }
  }
  for (let i = 0; i < 60; i++) door.update(1 / 30, player, [], false)
  assert.equal(door.mesh.position.z, resting)
})

test('the pocket door waits for the roaming cat and respects reduced motion', () => {
  const door = createBedroomDoor(new THREE.Scene())
  const player = spawn()
  const cat = { root: { position: { x: 2.25, z: 2.89 } } }
  door.toggle(player)
  door.update(1 / 60, player, [], true)
  assert.ok(door.mesh.position.z > 3.5)
  for (let i = 0; i < 38; i++) {
    door.update(1 / 30, player, [cat], false)
    cat.root.position.x += 0.06
    if (i > 19) assert.ok(door.mesh.position.z < 2.4)
  }
  door.update(0.4, player, [], false)
  assert.ok(door.mesh.position.z < 2.4)
  door.update(0.5, player, [], true)
  assert.ok(door.mesh.position.z > 2.4 && door.mesh.position.z < 2.9)
})

test('walk through the foyer to the bath and back to the chair', () => {
  followRoute([
    [1.88, 2.02],
    [1.88, 5.47], // skirt the island
    [4, 5.47],
    [4, 7.18], // apartment entrance
    [4, 5.99],
    [5.52, 5.99], // enter through the pocket door
    [5.52, 6.87], // beside the tub
    [5.52, 5.99],
    [1.88, 5.99],
    [1.88, 2.02],
    [0.76, 2.02],
  ])
})

test('the full vanity aisle is clear of both litter trays', () => {
  followRoute([
    [1.88, 2.02],
    [1.88, 5.99],
    [5.85, 5.99],
    [5.85, 5.235], // walk up to the near corner of the counter
    [5.85, 6.505], // pass the full width of the vanity
    [5.85, 5.87],
    [6.33 - radius, 5.87], // stand at the basin
  ])
})

test('the refrigerator is accessible all the way to the left wall', () => {
  followRoute([
    [0.76, 2.9],
    [-1.88, 2.9],
    [-1.88, 5.96],
    [-3.18, 5.96],
    [-3.18, 6.5],
  ])
})

test('the exit is confined to the front-door area and clears on departure', () => {
  const player = { x: 4, z: 5.47 }
  assert.equal(atFrontDoor(player), false)
  walk(player, 0, 0.85, 25)
  assert.equal(atFrontDoor(player), true)
  walk(player, 0, 2, 50)
  assert.equal(atFrontDoor(player), true)
  walk(player, 0, -1.93, 50)
  assert.equal(atFrontDoor(player), false)
  assert.equal(atFrontDoor({ x: 4.95, z: 6.85 }), false) // bathroom
  assert.equal(atFrontDoor({ x: 3.1, z: 6.75 }), false) // kitchen
})

// Hit each face head-on. A one-frame displacement exceeds the full apartment
// length, so merely testing the destination would tunnel through the walls.
const hits = [
  ['Hudson window', 1.88, 2.02, 0, -10, 1.88, radius],
  ['kitchen side wall', -1.88, 5.96, -10, 0, -3.4 + radius, 5.96],
  ['refrigerator', -3.18, 5.96, 0, 10, -3.18, 6.762 - radius],
  ['bedroom partition', 0.76, 4.03, 10, 0, 3.4 - radius, 4.03],
  ['bedroom exterior wall', 5.2, 0.52, 10, 0, 6.95 - radius, 0.52],
  ['wardrobe', 4.17, 2.9, 0, 10, 4.17, 4.09 - radius],
  ['bedroom rear wall', 3.76, 2.9, 0, 10, 3.76, 4.23 - radius],
  ['desk', 0.76, 2.02, 0, -10, 0.76, 1.02 + radius],
  ['hammock mount', 1.88, 0.48, -10, 0, 1.30 + radius, 0.48],
  ['cat pole', 1.88, 1.21, 10, 0, 2.55 - radius, 1.21],
  ['window hammock', 1.88, 0.33, 10, 0, 2.26 - radius, 0.33],
  ['chair', 0, 2.02, 0, -10, 0, 1.685 + radius],
  ['couch', 0.76, 2.3, -10, 0, -2.44 + radius, 2.3],
  ['bed', 0.76, 2.9, 10, 0, 4.7445 - radius, 2.9],
  ['island', 0, 2.9, 0, 10, 0, 4.738 - radius],
  ['occupied stool', -0.806, 2.9, 0, 10, -0.806, 4.102 - radius],
  ['counter', 0, 6.28, 0, 10, 0, 6.934 - radius],
  ['foyer entrance wall', 4, 5.47, 0, 10, 4, 7.6 - radius],
  ['bathroom partition', 4, 6.87, 10, 0, 4.5 - radius, 6.87],
  ['pocket door edge', 4.56, 5.99, 0, 10, 4.56, 6.4075 - radius],
  ['left litter tray', 5.12, 5.99, 0, -10, 5.12, 5.025 + radius],
  ['right litter tray', 5.78, 5.99, 0, -10, 5.78, 5.025 + radius],
  ['foyer to bedroom', 4, 5.47, 0, -10, 4, 4.35 + radius],
  ['vanity', 4, 5.99, 10, 0, 6.33 - radius, 5.99],
  ['toilet', 5.52, 6.87, 10, 0, 6.18 - radius, 6.87],
  ['bathtub', 5.52, 5.99, 0, 10, 5.52, 7.3 - radius],
]
for (const [name, steps] of [
  ['swept', 1],
  ['incremental', 400],
]) {
  test(`${name} movement stops one player radius before walls and furniture`, () => {
    for (const [label, x, z, dx, dz, endX, endZ] of hits) {
      const player = { x, z }
      walk(player, dx, dz, steps)
      at(player, endX, endZ, label)
    }
  })
}

test('diagonal motion slides along a wall, then releases when walking away', () => {
  const player = { x: 3.02, z: 3.91 }
  walk(player, 0.8, 0.57, 30)
  at(player, 3.4 - radius, 4.48, 'wall slide')
  walk(player, -0.52, 0, 20)
  at(player, 2.68, 4.48, 'leaving the wall')
})

test('diagonal motion preserves sideways travel along the desk edge', () => {
  const player = spawn()
  walk(player, 0.2, -1.9, 60)
  at(player, 0.96, 1.02 + radius, 'desk slide')
})
