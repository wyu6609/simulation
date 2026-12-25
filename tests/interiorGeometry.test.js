import assert from 'node:assert/strict'
import test from 'node:test'
import { DoubleSide, Raycaster, Scene, Vector3 } from 'three'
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
  const { geometry, material } = scene.getObjectByName('Contact shadows')
  assert.equal(material.side, DoubleSide)
  assert.equal(material.forceSinglePass, true)
  for (const part of ['Tub slider glass', 'Bedroom desktop glass']) {
    assert.equal(scene.getObjectByName(part).material.forceSinglePass, false)
  }
  const { attributes, index } = geometry
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(attributes.position, index.getX(i))
    b.fromBufferAttribute(attributes.position, index.getX(i + 1))
    c.fromBufferAttribute(attributes.position, index.getX(i + 2))
    assert.ok(a.sub(c).cross(b.sub(c)).lengthSq() > 0)
  }
})

test('moving frames share their apartment finish without coupling transforms or other apartments', () => {
  const scene = new Scene(), other = new Scene()
  createInterior(scene)
  createInterior(other)
  const shell = scene.getObjectByName('Apartment')
  assert.notEqual(shell.material, other.getObjectByName('Apartment').material)
  for (const name of ['Bathroom door', 'Bedroom door', 'Tub slider', 'Bedroom desktop']) {
    const frame = scene.getObjectByName(name).children.find(mesh => mesh.material.isMeshLambertMaterial)
    assert.equal(frame.material, shell.material, name)
    assert.notEqual(frame.parent, shell)
  }
})

test('downward ceiling faces span the apartment, including seams and wall edges', () => {
  const scene = new Scene()
  createInterior(scene)
  const shell = scene.getObjectByName('Apartment')
  const ray = new Raycaster(new Vector3(), new Vector3(0, 1, 0))
  // Probe both sides of each join, clear of the crown molding.
  for (const [x, z] of [
    [-3.37, 1], [6.949, 2], [6.951, 2], [9.32, 2],
    [6.949, 6], [6.951, 6], [7.32, 6],
    [3.8, 7.599], [3.8, 7.601], [3.8, 11.09],
    [6, 7.599], [6, 7.601], [6, 8.57],
  ]) {
    ray.ray.origin.set(x, 1.62, z)
    const [hit] = ray.intersectObject(shell, false)
    assert.ok(hit && Math.abs(hit.point.y - 2.85) < 1e-5, [x, z].join(', '))
    assert.ok(hit.face.normal.y < -0.99999)
  }
})
