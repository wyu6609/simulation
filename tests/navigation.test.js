import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createInterior } from '../src/interior.js'
import { atFrontDoor, movePlayer } from '../src/navigation.js'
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

test('walk through the foyer to the bath and back to the chair', () => {
  followRoute([
    [1.88, 2.02],
    [1.88, 5.47], // skirt the island
    [4, 5.47],
    [4, 7.18], // apartment entrance
    [4, 5.47],
    [5.52, 5.47], // enter through the pocket door
    [5.52, 6.35], // beside the tub
    [5.52, 5.47],
    [1.88, 5.47],
    [1.88, 2.02],
    [0.76, 2.02],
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

test('the exit is confined to the front-door rug and clears on departure', () => {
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
  ['chair', 0, 2.02, 0, -10, 0, 1.685 + radius],
  ['couch', 0.76, 2.3, -10, 0, -2.44 + radius, 2.3],
  ['bed', 0.76, 2.9, 10, 0, 4.7445 - radius, 2.9],
  ['island', 0, 2.9, 0, 10, 0, 4.738 - radius],
  ['occupied stool', -0.806, 2.9, 0, 10, -0.806, 4.102 - radius],
  ['counter', 0, 6.28, 0, 10, 0, 6.934 - radius],
  ['foyer entrance wall', 4, 5.47, 0, 10, 4, 7.6 - radius],
  ['bathroom partition', 4, 6.35, 10, 0, 4.5 - radius, 6.35],
  ['pocket door edge', 4.56, 5.47, 0, 10, 4.56, 5.8875 - radius],
  ['left litter tray', 5.12, 5.47, 0, -10, 5.12, 5.05 + radius],
  ['right litter tray', 5.78, 5.47, 0, -10, 5.78, 5.05 + radius],
  ['foyer to bedroom', 4, 5.47, 0, -10, 4, 4.35 + radius],
  ['vanity', 4, 5.47, 10, 0, 6.33 - radius, 5.47],
  ['toilet', 5.52, 6.35, 10, 0, 6.18 - radius, 6.35],
  ['bathtub', 5.52, 5.47, 0, 10, 5.52, 6.78 - radius],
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
