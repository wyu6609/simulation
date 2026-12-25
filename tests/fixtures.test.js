import assert from 'node:assert/strict'
import test from 'node:test'
import { Ray, Scene, Vector3 } from 'three'
import { bed, bedside } from '../src/bedroomLayout.js'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'

test('each light controls its own shade, halo and reflected spill and restores them exactly', () => {
  const scene = new Scene()
  const lights = createFixtures()
  createInterior(scene, undefined, undefined, lights)
  const original = new Map()
  scene.traverse(mesh => {
    const colors = mesh.geometry?.attributes.color
    if (colors) original.set(colors, colors.array.slice())
  })
  const affected = new Map()
  for (const name of ['kitchen', 'bath', 'bedLeft', 'bedRight', 'reading']) {
    lights.toggle(name)
    assert.equal(lights.isOn(name), false)
    let changed = 0
    for (const [colors, before] of original) {
      if (!affected.has(colors)) affected.set(colors, new Set())
      const used = affected.get(colors)
      if (before.every((value, i) => value === colors.array[i])) continue
      changed++
      before.forEach((value, i) => {
        if (value === colors.array[i]) return
        assert.ok(!used.has(i), 'another light already controls this channel')
        used.add(i)
      })
    }
    assert.ok(changed >= 3, name)
    lights.toggle(name)
    assert.equal(lights.isOn(name), true)
    for (const [colors, before] of original) assert.deepEqual(colors.array, before)
  }
})

test('switches agree on tap and aim, and cannot be used through a wall', () => {
  const lights = createFixtures()
  const player = { x: 5.73, y: 1.62, z: 5.59, yaw: 1.19, pitch: -0.55 }
  const ray = new Ray(new Vector3(player.x, player.y, player.z), new Vector3(-0.676, -0.445, -0.271).normalize())
  const action = lights.nearby(player)
  assert.equal(action.label, 'Turn off bathroom lights')
  assert.equal(lights.nearby(player, ray), action)
  lights.toggle(action.name)
  assert.equal(lights.nearby(player).label, 'Turn on bathroom lights')
  assert.equal(lights.nearby({ ...player, yaw: -1.57 }), null)
  assert.equal(lights.nearby({ ...player, x: 4.55, z: 5.3 }, ray), null)
})

test('the kitchen rocker is reachable beside the plant only on the kitchen side', () => {
  const lights = createFixtures()
  const player = { x: 2.66, y: 1.62, z: 6.45, yaw: -1.83, pitch: -0.5 }
  assert.equal(lights.nearby(player).name, 'kitchen')
  assert.equal(lights.nearby({ ...player, x: 3.89, yaw: 1.92 }), null)
})

test('both bedside lamps respond to aim and taps from their own aisle', () => {
  const lights = createFixtures()
  for (const [side, name] of [[-1, 'bedLeft'], [1, 'bedRight']]) {
    const x = bed.x + side * bedside.offset
    const eye = new Vector3(x, 1.62, 2.96)
    const target = new Vector3(x, bedside.height, bedside.z)
    const ray = new Ray(eye, target.clone().sub(eye).normalize())
    const player = { ...eye, yaw: Math.PI, pitch: Math.asin(ray.direction.y) }
    const action = lights.nearby(player)
    assert.equal(action.name, name)
    assert.equal(lights.nearby(player, ray), action)
    lights.toggle(name)
    assert.equal(lights.nearby(player).label, 'Turn on lamp')
    assert.equal(lights.nearby({ ...player, yaw: 0 }), null)
    assert.equal(lights.nearby({ ...player, yaw: 0, z: 4.72 }), null, 'through the rear wall')
  }
})
