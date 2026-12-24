import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createInterior } from '../src/interior.js'
import { movePlayer } from '../src/navigation.js'

const obstacles = [
  ...createInterior(new THREE.Scene()),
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

test('the living room, bedroom and both kitchen aisles connect to the chair', () => {
  const player = spawn()
  const route = [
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
  ]
  for (const [x, z] of route) {
    const dx = x - player.x,
      dz = z - player.z
    walk(player, dx, dz, Math.ceil(Math.hypot(dx, dz) / 0.03))
    at(player, x, z, 'walking route')
  }
})

// Hit each face head-on. A one-frame displacement exceeds the full apartment
// length, so merely testing the destination would tunnel through the walls.
const hits = [
  ['Hudson window', 1.88, 2.02, 0, -10, 1.88, radius],
  ['left wall', -1.88, 5.96, -10, 0, -3.4 + radius, 5.96],
  ['bedroom partition', 0.76, 4.03, 10, 0, 3.4 - radius, 4.03],
  ['bedroom exterior wall', 5.2, 0.52, 10, 0, 6.95 - radius, 0.52],
  ['bedroom rear wall', 4.17, 2.9, 0, 10, 4.17, 4.5 - radius],
  ['desk', 0.76, 2.02, 0, -10, 0.76, 1.02 + radius],
  ['chair', 0, 2.02, 0, -10, 0, 1.685 + radius],
  ['couch', 0.76, 2.3, -10, 0, -2.44 + radius, 2.3],
  ['bed', 0.76, 2.9, 10, 0, 4.7445 - radius, 2.9],
  ['island', 0, 2.9, 0, 10, 0, 4.738 - radius],
  ['counter', 0, 6.28, 0, 10, 0, 6.934 - radius],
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
