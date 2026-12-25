import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Vector3 } from 'three'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'

test('the furnished apartment shares indexed surfaces and preserves unit normals', () => {
  const scene = new Scene()
  createInterior(scene, undefined, undefined, createFixtures())
  const v = new Vector3()
  let bytes = 0
  scene.traverse(mesh => {
    if (!mesh.isMesh) return
    const { attributes, index } = mesh.geometry
    const { position, normal } = attributes
    assert.ok(index.array.every(i => i < position.count), mesh.name)
    bytes += index.array.byteLength
    for (const attribute of Object.values(attributes)) {
      assert.equal(attribute.count, position.count, mesh.name)
      bytes += attribute.array.byteLength
    }
    if (mesh.material.isMeshBasicMaterial) return
    for (let i = 0; i < normal.count; i++) {
      v.fromBufferAttribute(normal, i)
      assert.ok(Math.abs(v.length() - 1) < 0.00003, mesh.name)
    }
  })
  // Includes the walls, floor, furniture, moving panels, fixtures, and shadows.
  assert.ok(bytes < 4 * 1024 * 1024, `Interior geometry uses ${bytes} bytes`)
  const colors = name => scene.getObjectByName(name).geometry.attributes.color
  assert.ok(colors('Kitchen').array.some(value => value > 1), 'preserve overbright light spills')
  assert.ok(colors('Light fixtures').array instanceof Float32Array, 'clocks write linear RGB')
  assert.equal(colors('Cat pole').normalized, true)
  assert.ok(colors('Cat pole').getX(0) <= 1)
})

test('each transparent glow wedge and feathered contact triangle has area', () => {
  const scene = new Scene()
  createInterior(scene)
  const { attributes, index } = scene.getObjectByName('Contact shadows').geometry
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(attributes.position, index.getX(i))
    b.fromBufferAttribute(attributes.position, index.getX(i + 1))
    c.fromBufferAttribute(attributes.position, index.getX(i + 2))
    assert.ok(a.sub(c).cross(b.sub(c)).lengthSq() > 0)
  }
})
