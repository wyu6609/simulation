import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createBoatTraffic } from '../src/boats.js'

const clear = { night: 0, dusk: 0, clouds: 0, fog: 0 }
const river = -(2 + 37 * 3.2)
function setup() {
  const scene = new T.Group()
  const update = createBoatTraffic(scene, river)
  update(0, clear)
  return { boats: scene.children, update }
}

test('each boat fits its hull, cabin, navigation lights and widening wake in one draw', () => {
  const { boats } = setup()
  assert.equal(boats.length, 4)
  let triangles = 0
  for (const boat of boats) {
    assert.ok(boat.isMesh && boat.frustumCulled && boat.material.forceSinglePass)
    const { index, attributes } = boat.geometry
    const { position, color, effect } = attributes
    assert.equal(color.count, position.count)
    assert.equal(effect.count, position.count)
    triangles += index.count / 3
    const face = new T.Triangle()
    for (let i = 0; i < index.count; i += 3) {
      face.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2))
      assert.ok(face.getArea() > 0, boat.name)
    }
    const hull = new T.Box3(), tail = new T.Box3()
    let lights = 0
    for (let i = 0; i < position.count; i++) {
      const vertex = new T.Vector3().fromBufferAttribute(position, i)
      const trail = effect.getZ(i)
      if (!trail) {
        hull.expandByPoint(vertex)
        if (effect.getX(i) > 1) lights++
      } else {
        assert.ok(vertex.y > 0 && vertex.y < 0.25)
        assert.ok(effect.getY(i) > 0 && effect.getY(i) < 1)
        if (trail > 1) tail.expandByPoint(vertex)
      }
    }
    assert.ok(lights > 0 && hull.min.y < 0 && hull.max.y > 5)
    assert.ok(tail.max.x < hull.min.x && tail.min.z < hull.min.z && tail.max.z > hull.max.z)
  }
  assert.ok(triangles < 1500)
})

test('vessels face their travel direction, stay in separate lanes and fade before looping', () => {
  const { boats, update } = setup()
  const headings = boats.map(boat => new T.Vector3(1, 0, 0).applyQuaternion(boat.quaternion))
  assert.deepEqual(new Set(headings.map(v => Math.sign(v.x))), new Set([-1, 1]))
  const opacity = boat => boat.visible ? boat.material.uniforms.opacity.value : 0
  const passes = boats.map(() => 0)
  // The slowest route takes just under eight minutes to traverse.
  for (let tick = 1; tick <= 2500; tick++) {
    const previous = boats.map(boat => boat.position.clone())
    const alphas = boats.map(opacity)
    update(tick / 5, clear)
    boats.forEach((boat, i) => {
      assert.ok(Math.abs(opacity(boat) - alphas[i]) < 0.05)
      if (!boat.visible) return
      assert.equal(boat.position.y, river)
      for (let j = 0; j < i; j++) {
        if (boats[j].visible) assert.ok(boats[j].position.z - boat.position.z > 20)
      }
      if (!alphas[i]) passes[i]++
      else {
        const step = boat.position.clone().sub(previous[i])
        assert.ok(step.length() < 3 && step.normalize().dot(headings[i]) > 0.999)
      }
    })
  }
  assert.ok(passes.every(count => count >= 1))
})

test('dusk, fog and wind change lighting, visibility and bobbing without moving the lanes', () => {
  const { boats, update } = setup()
  const positions = boats.map(boat => boat.position.clone())
  const near = boats[0].material.uniforms
  const calm = Math.abs(near.motion.value.x)
  const daylight = near.lighting.value.x
  update(0, { ...clear, dusk: 1, windSpeed: 12 })
  assert.ok(near.night.value > 0 && near.night.value < 1)
  assert.ok(near.lighting.value.x < daylight && near.lighting.value.z < near.lighting.value.x)
  const swell = Math.abs(near.motion.value.x)
  assert.ok(swell > calm)
  update(0, { ...clear, night: 1, windSpeed: 100 })
  assert.equal(near.night.value, 1)
  assert.ok(near.lighting.value.z > near.lighting.value.x)
  assert.equal(Math.abs(near.motion.value.x), swell)
  assert.deepEqual(boats.map(boat => boat.position), positions)
  update(0, { ...clear, fog: 1 })
  assert.ok(boats[0].visible && near.opacity.value < 1)
  assert.ok(!boats.at(-1).visible)
  update(1, clear)
  assert.ok(boats.every(boat => boat.visible))
  assert.equal(near.time.value, 1)
  assert.equal(near.opacity.value, 1)
  assert.notEqual(Math.abs(near.motion.value.x), calm)
})
