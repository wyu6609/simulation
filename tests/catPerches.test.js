import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Scene, Vector3 } from 'three'
import { createCarry } from '../src/carry.js'
import { catPerches, findPerch, perchAt } from '../src/catPerches.js'
import { createCatReturn } from '../src/catReturn.js'
import { createCats } from '../src/cats.js'
import { createInterior } from '../src/interior.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

const scene = new Scene()
const doors = [createPocket(), createBedroomPocket()]
const obstacles = createInterior(scene, undefined, doors[0], undefined, doors[1])
const planner = createCatReturn(obstacles, doors)

function aim({ top, landing, via }) {
  const { x, z } = via ? { x: 2.11, z: 1.4 } : landing
  const y = 1.62
  const yaw = Math.atan2(x - top.x, z - top.z)
  const pitch = Math.atan2(top.y - y, Math.hypot(x - top.x, z - top.z))
  return { x, y, z, yaw, pitch }
}

test('each perch rests on real upholstery with clear headroom and a reachable floor exit', () => {
  scene.updateMatrixWorld()
  const apartment = scene.getObjectByName('Apartment')
  const down = new Vector3(0, -1, 0)
  for (const { top, landing, via } of catPerches) {
    const origin = top.clone().addScaledVector(down, -0.43)
    const hit = new Raycaster(origin, down).intersectObject(apartment)[0]
    assert.ok(Math.abs(hit.point.y - top.y) < 0.013, top.toArray().join(','))
    assert.deepEqual(planner.place(landing.x, landing.z), landing)
    if (via) assert.ok(perchAt(via))
  }
})

test('a cat or a reserved return path blocks placement without selecting a different cushion', () => {
  for (const perch of catPerches) {
    const player = aim(perch)
    assert.equal(findPerch(player, 1.6, [perch.top]), null)
    assert.equal(findPerch(player, 1.6, [perch.landing]), null)
    assert.equal(findPerch({ ...player, yaw: player.yaw + Math.PI }, 1.6), null)
    assert.equal(findPerch({ ...player, x: 3.8 }, 1.6), null)
  }
})

test('desktop and portrait can jump to all three cushions, tree tops, pole steps and window sling', () => {
  assert.equal(catPerches.filter(p => p.kind === 'couch').length, 3)
  assert.equal(catPerches.filter(p => p.kind === 'tree').length, 6)
  for (const aspect of [1.65, 0.47]) {
    const { cats } = createCats(new Scene(), () => 0.8)
    const cat = cats[2]
    const carry = createCarry({ aspect }, cats, obstacles, doors, { meow() {} })
    for (const perch of catPerches) {
      const from = { x: -0.87, y: 1.62, z: 3.72, yaw: 0, pitch: -1 }
      assert.ok(carry.pickUp(from, carry.nearby(from)))
      const player = aim(perch)
      carry.update(0.66, player)
      cat.update(0.66, 0.66, player)
      assert.equal(findPerch(player, aspect, cat.others), perch)
      assert.ok(carry.putDown(player))
      let visited = !perch.via, landed = false
      for (let n = 1; n < 540 && (cat.held || cat.returning); n++) {
        carry.update(1 / 30, player)
        cat.update(0.66 + n / 30, 1 / 30, player)
        if (!cat.returning) continue
        const p = cat.root.position
        if (!landed) {
          assert.equal(perchAt(p), perch)
          landed = true
        }
        if (perch.via && p.distanceTo(perch.via) < 0.001) visited = true
      }
      assert.ok(landed && visited && cat.canCarry)
      assert.ok(cat.root.position.equals(cat.home.position))
    }
  }
})
