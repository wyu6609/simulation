import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { layout } from '../src/entryLayout.js'
import { bedroom } from '../src/bedroomLayout.js'
import { createFloor } from '../src/floor.js'

test('walnut boards cover both rooms with one upward-facing surface and mipmapped seams', () => {
  const scene = new THREE.Scene()
  let seed = 481
  createFloor(scene, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const floor = scene.getObjectByName('Walnut floor')
  assert.ok(floor.receiveShadow && floor.material.map.generateMipmaps)
  const { position, normal, uv } = floor.geometry.attributes
  assert.equal(position.count, uv.count)
  assert.ok(floor.geometry.index.count / 3 < 1000)
  let area = 0
  for (let i = 0; i < position.count; i += 4) {
    const width = position.getX(i + 2) - position.getX(i)
    const length = position.getZ(i + 1) - position.getZ(i)
    assert.ok(width > 0 && length > 0)
    assert.equal(normal.getY(i), 1)
    assert.equal(position.getY(i), 0)
    area += length * width
  }
  const extension = (bedroom.right - 6.95) * bedroom.back
  const landing = (layout.landingRight - layout.landingLeft) * (layout.exitWall - layout.kitchenBack)
  const closet = layout.closetDepth * 1.8
  assert.ok(Math.abs(area - (10.35 * 7.6 + landing + extension + closet)) < 0.0001)
  const down = new THREE.Raycaster(new THREE.Vector3(bedroom.right - 0.45, 1, 2.9), new THREE.Vector3(0, -1, 0))
  assert.equal(down.intersectObject(floor).length, 1)
  down.ray.origin.set(layout.exitX, 1, layout.exitWall - 0.25)
  assert.equal(down.intersectObject(floor).length, 1, 'walnut runs up to the front door')
  down.ray.origin.set(layout.landingLeft - layout.closetDepth / 2, 1, layout.closetZ)
  assert.equal(down.intersectObject(floor).length, 1, 'boards continue into the sneaker closet')
  down.ray.origin.set(bedroom.right - 0.45, 1, bedroom.back + 0.5)
  assert.equal(down.intersectObject(floor).length, 0, 'the extension ends at the bedroom wall')
})
