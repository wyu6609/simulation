import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { keycapGeometry } from '../src/desk.js'

test('beveled keycaps are closed, face outward and stay below their RGB legends', () => {
  for (const units of [1, 1.25, 1.5, 1.75, 2, 2.25, 6.25]) {
    const width = units * 0.025
    const cap = keycapGeometry(width)
    cap.computeBoundingBox()
    const { min, max } = cap.boundingBox
    assert.ok(max.x - min.x < width && max.z - min.z < 0.027)
    const clearance = 0.0473 - (0.0395 + max.y)
    assert.ok(clearance > 0 && clearance < 0.0005)
    const ids = cap.index.array
    assert.ok(ids.length / 3 <= 36 && cap.attributes.position.count < ids.length)
    const edges = new Set()
    const point = i => new THREE.Vector3().fromBufferAttribute(cap.attributes.position, ids[i])
    for (let i = 0; i < ids.length; i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2)
      const outward = THREE.Triangle.getNormal(a, b, c, new THREE.Vector3())
      assert.ok(outward.dot(a) > 0)
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        // Adjacent faces share positions but use distinct normals.
        if (!edges.delete(`${v.toArray()}|${u.toArray()}`)) edges.add(`${u.toArray()}|${v.toArray()}`)
      }
    }
    assert.equal(edges.size, 0)
  }
})
