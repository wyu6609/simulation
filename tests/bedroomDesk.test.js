import assert from 'node:assert/strict'
import test from 'node:test'
import { Ray, Raycaster, Scene, Vector3 } from 'three'
import { createDeskLift } from '../src/bedroomDesk.js'
import { bedroomDesk } from '../src/bedroomLayout.js'
import { prepareTransforms } from '../src/sceneTransforms.js'
import { createInterior } from '../src/interior.js'

const { x, z } = bedroomDesk
const eye = new Vector3(x, 1.62, z + 1.1)
const player = { ...eye, yaw: 0, pitch: -0.3 }
const tap = height => new Ray(eye, new Vector3(x + 0.6, height - 0.056, z + 0.38).sub(eye).normalize())

test('tap and keyboard target the same height control only from the front aisle', () => {
  const scene = new Scene()
  createInterior(scene)
  const lift = createDeskLift(scene.getObjectByName('Bedroom desktop'), () => {})
  const prompt = lift.nearby(player)
  assert.equal(prompt.label, 'Lower desk')
  assert.equal(lift.nearby(player, tap(1.1)), prompt)
  assert.equal(lift.nearby({ ...player, x: 3.2 }, tap(1.1)), null)
  assert.equal(lift.nearby({ ...player, yaw: Math.PI }), null)
  assert.equal(lift.nearby({ ...player, z: 2.9 }), null)
  lift.toggle()
  lift.update(0, true)
  assert.equal(lift.nearby(player, tap(0.74)).label, 'Raise desk')
  assert.equal(lift.nearby(player, tap(1.1)), null)
})

test('desktop, keyboard and monitor move together, reverse smoothly and only rebake at rest', () => {
  const scene = new Scene()
  createInterior(scene)
  const top = scene.getObjectByName('Bedroom desktop')
  let updates = 0
  const lift = createDeskLift(top, () => updates++)
  function heights() {
    return [[0.7, 0.29], [0, 0.15], [0, -0.18]].map(([dx, dz]) => {
      const ray = new Raycaster(new Vector3(x + dx, 2, z + dz), new Vector3(0, -1, 0))
      return ray.intersectObject(top)[0].point.y
    })
  }
  const initial = heights()
  assert.ok(initial[2] > initial[1] && initial[1] > initial[0])
  lift.toggle()
  lift.update(0.6, false)
  assert.ok(Math.abs(top.position.y + 0.18) < 0.001)
  lift.toggle()
  lift.update(0.1, false)
  assert.ok(top.position.y > -0.18 && top.position.y < 0)
  assert.equal(updates, 0)
  lift.toggle()
  lift.update(1.2, false)
  lift.update(0.2, false)
  assert.equal(updates, 1)
  heights().forEach((height, i) => assert.ok(Math.abs(initial[i] - height - 0.36) < 0.001))
  lift.toggle()
  lift.update(0, true)
  assert.deepEqual(heights(), initial)
  assert.equal(updates, 2)
})

test('the desk lift stays current while the room reuses its matrices across eye and mirror draws', () => {
  const scene = new Scene()
  createInterior(scene)
  const shell = scene.getObjectByName('Apartment')
  const top = scene.getObjectByName('Bedroom desktop')
  const lift = createDeskLift(top, () => {})
  const begin = prepareTransforms(scene)
  let walks = 0
  const update = shell.updateMatrixWorld.bind(shell)
  shell.updateMatrixWorld = force => { walks++; update(force) }
  function draw() {
    begin()
    scene.onBeforeRender()
    scene.onBeforeRender()
    assert.ok(top.children[0].matrixWorld.elements[13] === top.position.y)
  }
  draw()
  lift.toggle()
  for (let i = 0; i < 8; i++) {
    lift.update(.2,false)
    draw()
  }
  assert.equal(walks,1)
  assert.equal(top.position.y,-.36)
  lift.toggle()
  lift.update(0,true)
  draw()
  assert.ok(top.position.y === 0)
})
