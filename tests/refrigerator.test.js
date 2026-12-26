import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createRefrigerator, fridge } from '../src/refrigerator.js'

const front = { x: fridge.x, y: 1.62, z: fridge.z - 1.23, yaw: Math.PI, pitch: -0.12 }

test('both French doors open around their hinges, with bins and photographs attached', () => {
  const unit = createRefrigerator(new THREE.Scene())
  assert.equal(unit.root.getObjectByName('Modeled groceries'),undefined)
  const { doors, root, light, shelves } = unit
  assert.equal(doors.length, 2)
  assert.ok(doors.every(door => door.parent === root && door.children.length === 2))
  assert.ok(shelves.getObjectByName('Modeled groceries'))
  assert.ok(shelves.getObjectByName('Glass shelves and crisper'))
  assert.equal(shelves.visible, false)
  assert.equal(light.value, 0)
  assert.equal(unit.nearby(front).label, 'Open refrigerator')
  assert.ok(unit.toggle(front))
  unit.update(0.275, front)
  assert.ok(unit.progress > 0 && unit.progress < 1)
  assert.ok(shelves.visible && light.value > 0)
  assert.ok(doors[0].rotation.y > 0 && doors[1].rotation.y < 0)
  assert.ok(unit.obstacles.every(o => o.d > 0.3))
  unit.update(1, front)
  assert.equal(unit.progress, 1)
  assert.equal(unit.nearby(front).label, 'Close refrigerator')
  assert.ok(Math.abs(doors[0].rotation.y - Math.PI / 2) < 1e-6)
  assert.ok(unit.toggle(front))
  unit.update(1, front)
  assert.equal(unit.progress, 0)
  assert.equal(shelves.visible, false)
  assert.equal(light.value, 0)
})

test('doors close automatically on leaving and never open through the viewer', () => {
  const unit = createRefrigerator(new THREE.Scene())
  const near = { ...front, z: fridge.z - 0.31 }
  const away = { ...front, z: fridge.z - 2.7 }
  assert.equal(unit.nearby(near).label, 'Open refrigerator')
  assert.equal(unit.toggle(near), false)
  assert.equal(unit.nearby({ ...front, yaw: 0 }), null)
  assert.equal(unit.nearby(away), null)
  assert.ok(unit.toggle(front))
  unit.update(0, front, true)
  assert.equal(unit.progress, 1)
  unit.update(1, near)
  assert.equal(unit.progress, 1)
  assert.equal(unit.toggle(near), false)
  unit.update(1, away)
  assert.equal(unit.open, false)
  assert.equal(unit.progress, 0)
  assert.equal(unit.nearby(front).label, 'Open refrigerator')
  // Tap any part of the real refrigerator with the mobile aiming ray.
  const ray = new THREE.Ray(new THREE.Vector3(front.x, front.y, front.z), new THREE.Vector3(0, 0, 1))
  assert.equal(unit.nearby({ ...front, yaw: 0 }, ray).label, 'Open refrigerator')
})

test('the interaction prompt survives close approaches, freezer aim, and oblique views', () => {
  const unit = createRefrigerator(new THREE.Scene())
  const close = { ...front, z: fridge.z - 0.31 }
  assert.equal(unit.nearby(close).label, 'Open refrigerator')
  assert.equal(unit.nearby({ ...front, pitch: -0.75 }).label, 'Open refrigerator')
  assert.equal(unit.nearby({ ...front, x: fridge.x + 0.62 }).label, 'Open refrigerator')
  assert.equal(unit.nearby({ ...front, z: fridge.z - 2.1 }).label, 'Open refrigerator')
  assert.ok(unit.activate(close, []))
  assert.ok(close.z < fridge.z - 0.69)
  unit.update(1, close)
  assert.equal(unit.progress, 1)
  assert.equal(unit.nearby(close).label, 'Close refrigerator')
  assert.ok(unit.activate(close, []))
  unit.update(1, close)
  assert.equal(unit.progress, 0)
  const blocked = { ...front, z: fridge.z - 0.31 }
  assert.equal(unit.activate(blocked, [{ x: fridge.x, z: fridge.z - 0.94, w: 1, d: 0.45 }]), false)
  assert.equal(unit.open, false)
})

test('closed doors skip rack contents and glazing, reopening restores the full batches', () => {
  const unit = createRefrigerator(new THREE.Scene())
  for (const open of [false, true, false, true]) {
    if (open !== unit.open) assert.ok(unit.toggle(front))
    unit.update(1, front)
    for (const door of unit.doors) {
      const [panel, bins] = door.children
      const { drawRange, index } = panel.geometry
      assert.equal(bins.visible, open)
      assert.equal(drawRange.start, 0)
      if (open) assert.ok(drawRange.count >= index.count)
      else assert.ok(drawRange.count > 0 && drawRange.count < index.count / 4)
    }
  }
})

test('lamp power is local to the appliance and reuses the same shaders and batches across door cycles', () => {
  const scene = new THREE.Scene()
  const unit = createRefrigerator(scene)
  const panel = unit.doors[0].children[0]
  const material = panel.material
  assert.equal(unit.root.getObjectByName('Modeled groceries'), undefined)
  assert.equal(unit.light.value, 0)
  unit.toggle(front)
  unit.update(0.1, front)
  assert.ok(unit.light.value > 0 && unit.light.value < 0.22)
  const groceries = unit.shelves.getObjectByName('Modeled groceries')
  const glazing = unit.shelves.getObjectByName('Glass shelves and crisper')
  assert.equal(glazing.material, unit.doors[0].children[1].material)
  for (const [mesh, type] of [[panel, 'standard'], [groceries, 'lambert'], [glazing, 'phong']]) {
    const shader = { ...THREE.ShaderLib[type], uniforms: {} }
    mesh.material.onBeforeCompile(shader)
    assert.equal(shader.uniforms.fridgePower, unit.light)
    assert.match(shader.fragmentShader, /getSpotAttenuation/)
    if (mesh === panel) assert.ok(shader.uniforms.fibres)
  }
  for (const open of [true, false, true]) {
    if (open !== unit.open) unit.toggle(front)
    unit.update(1, front)
    assert.equal(unit.light.value, open ? 0.22 : 0)
    assert.equal(scene.getObjectByProperty('isLight', true), undefined)
    assert.equal(panel.material, material)
    assert.equal(unit.shelves.getObjectByName('Modeled groceries'), groceries)
  }
})

test('reusable primitive templates produce valid indices and normals on every batch', () => {
  const unit = createRefrigerator(new THREE.Scene())
  unit.toggle(front)
  unit.update(1, front)
  unit.root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { index, attributes: { position, normal } } = mesh.geometry
    assert.equal(index.count % 3, 0)
    assert.ok(index.array.every(i => i < position.count))
    assert.ok(position.array.every(Number.isFinite))
    assert.equal(normal.count, position.count)
    const n = new THREE.Vector3()
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) < 1e-5)
    }
  })
})

test('stocked surfaces fit the cached culling bounds and stay inside the combined buffer budget', () => {
  const unit = createRefrigerator(new THREE.Scene())
  const groceries = unit.prepare().getObjectByName('Modeled groceries')
  const point = new THREE.Vector3()
  for (const mesh of [groceries, ...unit.doors.map(door => door.children[0])]) {
    const { boundingSphere, attributes: { position } } = mesh.geometry
    assert.ok(boundingSphere)
    for (let i = 0; i < position.count; i++) {
      assert.ok(boundingSphere.containsPoint(point.fromBufferAttribute(position, i)), mesh.name)
    }
  }
  let bytes = 0, triangles = 0, draws = 0
  unit.toggle(front)
  unit.update(1, front)
  unit.root.traverseVisible(mesh => {
    if (!mesh.isMesh) return
    const { attributes, index } = mesh.geometry
    for (const attribute of [...Object.values(attributes), index]) bytes += attribute.array.byteLength
    triangles += index.count / 3
    draws++
  })
  assert.equal(draws, 8)
  assert.ok(triangles <= 34520)
  assert.ok(bytes <= 1024 * 1024)
})
