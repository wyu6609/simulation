import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createAirTraffic } from '../src/airTraffic.js'

const clear = { day: 1, night: 0, dusk: 0, rain: 0, snow: 0, clouds: 0, fog: 0, wind: 0 }
const river = -(2 + 37 * 3.2)
function setup() {
  const scene = new THREE.Group()
  const update = createAirTraffic(scene, river)
  const plane = scene.getObjectByName('Hudson airliner')
  const heli = scene.getObjectByName('Hudson helicopter')
  return { scene, plane, heli, update }
}

test('two compact, independently culled aircraft cross above the desk on opposing courses', () => {
  const { plane, heli, update, scene } = setup()
  assert.equal(scene.children.length, 2)
  let triangles = 0
  for (const [craft, crossing, direction] of [[plane, 5, 1], [heli, 21, -1]]) {
    assert.ok(craft.frustumCulled && craft.material.forceSinglePass)
    triangles += craft.geometry.index.count / 3
    update(crossing, clear)
    assert.ok(craft.visible && craft.material.opacity === 1)
    assert.equal(Math.abs(craft.position.x), 0)
    const slope = (craft.position.y - 1.295) / -craft.position.z
    assert.ok(slope > 0.14 && slope < 0.4)
    const start = craft.position.clone()
    update(crossing + 1, clear)
    const displacement = craft.position.clone().sub(start)
    assert.equal(Math.sign(displacement.x), direction)
    assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(craft.quaternion).dot(displacement.normalize()) > 0.999)
    update(crossing + 17, clear)
    assert.ok(!craft.visible)
  }
  assert.ok(triangles < 500)
})

test('flights fade before wrapping and keep separate airspace over repeated passes', () => {
  const { plane, heli, update } = setup()
  let overlap = false
  update(19, clear)
  for (let i = 1; i <= 3300; i++) {
    const a = plane.visible ? plane.material.opacity : 0
    const b = heli.visible ? heli.material.opacity : 0
    update(19 + i / 10, clear)
    assert.ok(Math.abs((plane.visible ? plane.material.opacity : 0) - a) < 0.06)
    assert.ok(Math.abs((heli.visible ? heli.material.opacity : 0) - b) < 0.06)
    if (plane.visible && heli.visible) {
      overlap = true
      assert.ok(plane.position.y - heli.position.y > 75)
    }
  }
  assert.ok(overlap)
})

test('only the rotors and beacon change during flight, weather changes visibility without moving the route', () => {
  const { plane, heli, update } = setup()
  update(21, clear)
  const { color, position } = heli.geometry.attributes
  const original = position.array.slice()
  const day = heli.material.color.clone()
  update(21.25, clear)
  assert.deepEqual(position.array.slice(0, -36), original.slice(0, -36))
  assert.notDeepEqual(position.array.slice(-36), original.slice(-36))
  assert.ok(position.updateRanges.length === 1 && color.updateRanges.length <= 1)
  update(21, { ...clear, day: 0, night: 1, rain: 0.8 })
  assert.ok(heli.material.color.r < day.r && heli.material.opacity < 1)
  assert.deepEqual(position.array, original)
  update(5, { ...clear, fog: 1 })
  assert.ok(!plane.visible)
  update(5, clear)
  assert.ok(plane.visible)
  const before = plane.geometry.attributes.color.array.slice()
  update(6, clear)
  assert.notDeepEqual(plane.geometry.attributes.color.array, before)
})
