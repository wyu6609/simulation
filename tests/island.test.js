import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCompanion } from '../src/companion.js'
import { createInterior } from '../src/interior.js'
import { islandSeat, laptop, stoolLeg, stoolFootrest } from '../src/island.js'

test('the island has an open basin, recessed strainer and separate mixer levers', () => {
  const scene = new THREE.Scene()
  createInterior(scene)
  scene.updateMatrixWorld()
  const island = [scene.getObjectByName('Island'), scene.getObjectByName('Granite counters')]
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  function height(x, z, from = 1.6) {
    ray.ray.origin.set(x, from, z)
    return ray.intersectObjects(island, false)[0].point.y
  }
  const counter = height(0.66, 5.33)
  assert.ok(Math.abs(counter - laptop.y) < 0.001)
  const lip = height(-0.084, 5.33)
  assert.ok(lip > counter && lip < counter + 0.01)
  for (const x of [0, 0.18, 0.36, 0.5]) {
    for (const z of [5.18, 5.33, 5.48]) {
      const depth = counter - height(x, z)
      assert.ok(depth > 0.19 && depth < 0.22, `basin depth at ${x}, ${z}`)
    }
  }
  // Probe below the spout. The strainer stands just proud of its dark recess.
  assert.ok(height(0.248, 5.3325, 1) > height(0.273, 5.343, 1))
  for (const side of [-1, 1]) {
    assert.ok(height(0.248 + side * 0.21, 5.029) > counter + 0.08)
    assert.ok(Math.abs(height(0.248 + side * 0.07, 5.029) - counter) < 0.0001)
  }
  assert.ok(height(0.248, 5.16) > counter + 0.4)
})

test('a single granite batch wraps the island cutout continuously and leaves the range clear', () => {
  const scene = new THREE.Scene()
  createInterior(scene)
  scene.updateMatrixWorld()
  const countertops = scene.getObjectByName('Granite counters')
  const { map } = countertops.material
  assert.equal(map.wrapS, THREE.RepeatWrapping)
  assert.equal(map.wrapT, THREE.RepeatWrapping)
  assert.ok(map.generateMipmaps)
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  function sample(x, z) {
    ray.ray.origin.set(x, 1.5, z)
    return ray.intersectObject(countertops, false)[0]
  }
  for (const x of [-0.084, 0.58]) {
    for (const z of [4.95, 5.66]) {
      const a = sample(x - 0.001, z), b = sample(x + 0.001, z)
      assert.ok(Math.abs(a.point.y - laptop.y) < 0.001)
      assert.ok(Math.abs(a.point.y - b.point.y) < 0.0001)
      assert.ok(a.uv.distanceTo(b.uv) < 0.003, 'no seam in the stone grain')
    }
  }
  assert.ok(sample(-1, 7.3) && sample(2, 7.3))
  assert.equal(sample(0.559, 7.3), undefined)
  assert.equal(sample(0.248, 5.33), undefined)
})

test('Snowball stays seated facing the typist and follows her hands', () => {
  const { cats } = createCats(new THREE.Scene())
  const snowball = cats.find((cat) => cat.name === 'Snowball')
  const { root } = snowball
  const facing = new THREE.Vector3().copy(islandSeat).sub(root.position).setY(0).normalize()
  assert.ok(root.getWorldDirection(new THREE.Vector3()).dot(facing) > 0.99)
  assert.equal(root.position.y, laptop.y)
  assert.ok(root.position.x - laptop.x > 0.35)
  const head = root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[1]
  const pitch = []
  for (let i = 0; i < 90; i++) {
    snowball.update(i / 10, 0.1)
    assert.ok(head.getWorldPosition(new THREE.Vector3()).y > laptop.y + 0.22)
    pitch.push(head.rotation.x)
  }
  assert.ok(Math.min(...pitch) < -0.28 && Math.max(...pitch) > 0.38)
})

test('the companion looks from the MacBook to Snowball between typing bursts', () => {
  const scene = new THREE.Scene()
  const update = createCompanion(scene)
  const face = scene.getObjectByName('passenger-face')
  function gaze(t) {
    update(t)
    face.parent.updateWorldMatrix(true, false)
    return new THREE.Vector3(-1, 0, 0).transformDirection(face.parent.matrixWorld)
  }
  const typing = gaze(1)
  const glance = gaze(8.4)
  assert.ok(typing.z > 0.68 && typing.y < -0.4)
  assert.ok(glance.x > 0.42)
  assert.ok(gaze(11).dot(typing) > 0.99)
})

test('shortened feet rest on top of the stool ring without clipping the rail or its legs', () => {
  const scene = new THREE.Scene()
  createCompanion(scene)
  const feet = scene.getObjectsByProperty('name', 'Companion foot')
  assert.equal(feet.length, 2)
  const { radius, tube, y } = stoolFootrest
  // The same polygonal tube as the island batch, including its flat upper
  // face. Test surface-to-surface clearance rather than a bounding sphere.
  const rail = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 6, 16).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  rail.position.set(islandSeat.x, y, islandSeat.z)
  scene.add(rail)
  scene.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  const point = new THREE.Vector3()
  const legs = []
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const { lower, upper } = stoolLeg
    legs.push(new THREE.Line3(
      new THREE.Vector3(islandSeat.x + a * lower[0], lower[1], islandSeat.z + b * lower[2]),
      new THREE.Vector3(islandSeat.x + a * upper[0], upper[1], islandSeat.z + b * upper[2])))
  }
  const anchor = new THREE.Vector3(), axis = new THREE.Vector3()
  for (const foot of feet) {
    foot.geometry.computeBoundingBox()
    assert.ok(Math.abs(foot.geometry.boundingBox.getSize(point).x - .241 * .82) < .001,
      '18% shorter from the ankle pivot')
    assert.equal(foot.position.lengthSq(), 0, 'foot remains attached to the ankle hinge')
    const tilt = point.set(-1, 0, 0).transformDirection(foot.matrixWorld).y
    assert.ok(tilt < -.19 && tilt > -.35, 'relaxed, slightly raised heel')
    const bounds = new THREE.Box3().setFromObject(foot, true)
    assert.ok(bounds.getSize(point).z < .20, 'compact seated profile')
    let gap = Infinity, support = null
    for (let x = bounds.min.x; x <= bounds.max.x; x += .0015) {
      for (let z = bounds.min.z; z <= bounds.max.z; z += .0015) {
        ray.ray.origin.set(x, .8, z)
        const top = ray.intersectObject(rail, false)[0]
        if (!top) continue
        const sole = ray.intersectObject(foot, false).at(-1)
        if (!sole) continue
        const clearance = sole.point.y - top.point.y
        if (clearance < gap) {
          gap = clearance
          support = foot.worldToLocal(sole.point.clone())
        }
      }
    }
    assert.ok(gap >= -.0002 && gap < .0015, `sole rests on top of the ring: ${gap}`)
    assert.ok(support.x < -.07 && support.x > -.125, 'forefoot pad bears the weight, not the toes')
    const vertices = foot.geometry.attributes.position
    // The first 17 vertices are the open proximal ankle loop. It must be
    // inside the trouser shaft, not exposed at the cuff after the new tilt.
    const knee = foot.parent.parent
    for (let i = 0; i <= 16; i++) {
      anchor.fromBufferAttribute(vertices, i).applyMatrix4(foot.matrixWorld)
      const inside = knee.worldToLocal(anchor)
      assert.ok(inside.y > -.355 && inside.y < -.30 && Math.hypot(inside.x, inside.z) < .033,
        'upper ankle is concealed within the trouser cuff')
    }
    for (let i = 0; i < vertices.count; i++) {
      anchor.fromBufferAttribute(vertices, i).applyMatrix4(foot.matrixWorld)
      for (const leg of legs) {
        leg.closestPointToPoint(anchor, true, axis)
        assert.ok(anchor.distanceTo(axis) > stoolLeg.radius + .005, 'clear of each steel leg')
      }
    }
  }
  rail.geometry.dispose()
  rail.material.dispose()
})

test('both stools share a closed foot ring meeting all four splayed legs', () => {
  const scene = new THREE.Scene()
  createInterior(scene)
  scene.updateMatrixWorld()
  const island = scene.getObjectByName('Island')
  const { y, tube, radius } = stoolFootrest
  const positions = island.geometry.attributes.position
  // Look for a closed ring of vertices at each center rather than a
  // floating straight rail. All samples must come from the shared batch.
  for (const { x, z } of [islandSeat, { x: .806, z: 4.579 }]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, .05)
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8
      ray.ray.origin.set(x + radius * Math.cos(a), y + .025, z + radius * Math.sin(a))
      assert.ok(ray.intersectObject(island, false).length, `rail segment ${i}`)
    }
    // Calculate the exact leg axes at the height of the footrest.
    const { lower, upper } = stoolLeg
    const t = (y - lower[1]) / (upper[1] - lower[1])
    const dx = THREE.MathUtils.lerp(lower[0], upper[0], t)
    const dz = THREE.MathUtils.lerp(lower[2], upper[2], t)
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      const joint = new THREE.Vector3(x + dx * u, y, z + dz * v)
      // Ring/leg overlap: the axes meet within the radii, even with
      // the polygonal approximation of the ring.
      let distance = Infinity
      const point = new THREE.Vector3()
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i)
        if (Math.abs(Math.hypot(point.x - x, point.z - z) - radius) <= tube + .001 &&
            Math.abs(point.y - y) <= tube + .001)
          distance = Math.min(distance, point.distanceTo(joint))
      }
      assert.ok(distance <= tube + stoolLeg.radius, 'leg contacts rail')
    }
  }
})
