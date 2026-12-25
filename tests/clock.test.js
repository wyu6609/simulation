import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createClock } from '../src/clock.js'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'

// Sample the four digits from the player's side, in reading order.
function readDisplay(lights, x, y, z) {
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0, 0.02)
  const numerals = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f]
  const points = [[0, 2], [1, 1], [1, -1], [0, -2], [-1, -1], [-1, 1], [0, 0]]
  let result = ''
  for (const column of [0.05, 0.018, -0.018, -0.05]) {
    let mask = 0
    for (const [i, [dx, dy]] of points.entries()) {
      ray.ray.origin.set(x + column - dx * 0.01, y + dy * 0.01, z - 0.01)
      const [hit] = ray.intersectObject(lights)
      assert.ok(hit, 'clock segment faces the kitchen')
      if (lights.geometry.attributes.color.getY(hit.face.a) > 0.5) mask |= 1 << i
    }
    result += mask ? numerals.indexOf(mask) : ' '
  }
  return result
}

test('both appliances follow the computer clock across minute changes and daylight saving time', () => {
  const clock = createClock()
  const scene = new THREE.Scene()
  const fixtures = createFixtures()
  createInterior(scene, clock, undefined, fixtures)
  const lights = scene.getObjectByName('Light fixtures')
  let time
  clock.onMinute((value) => {
    time = value
  })
  for (const [utc, expected] of [
    ['2026-03-08T06:59Z', '1:59 AM'],
    ['2026-03-08T07:00Z', '3:00 AM'],
    ['2026-06-20T16:08Z', '12:08 PM'],
    ['2026-12-24T05:00Z', '12:00 AM'],
    ['2026-12-24T11:47Z', '6:47 AM'],
  ]) {
    clock.update(Date.parse(utc))
    fixtures.toggle('kitchen')
    assert.equal(time, expected)
    const digits = expected.replace(/\D/g, '').padStart(4)
    assert.equal(readDisplay(lights, 0.158, 1.868, 7.042), digits)
    assert.equal(readDisplay(lights, 0.559, 0.796, 6.801), digits)
    const version = lights.geometry.attributes.color.version
    clock.update(Date.parse(utc) + 59000)
    assert.equal(lights.geometry.attributes.color.version, version)
  }
})
