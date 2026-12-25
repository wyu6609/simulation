import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createManhattan } from '../src/sky/manhattan.js'

const river = -120.4

test('both skyline profiles retain the landmark geometry and angular coverage within budget', () => {
  const desktop = createManhattan({}, river)
  const phone = createManhattan({}, river, true)
  function stats(city) {
    let triangles = 0, calls = 0
    let left = 0, right = 0
    const matrix = new THREE.Matrix4()
    city.traverse(obj => {
      if (obj.isPoints) calls++
      if (!obj.isMesh) return
      calls++
      const { attributes, index } = obj.geometry
      const { position, normal, uv, building } = attributes
      triangles += (index?.count ?? position.count) / 3 * obj.count
      assert.equal(normal.count, position.count)
      assert.equal(uv.count, position.count)
      assert.equal(building.itemSize, 4)
      assert.equal(building.count, obj.isInstancedMesh ? obj.count : position.count)
      assert.ok(uv.array.every(v => v >= 0 && v <= 1))
      for (let i = 0; i < building.count; i++) {
        assert.ok(Number.isInteger(building.getY(i)))
        assert.ok(building.getZ(i) > 0 && building.getW(i) > 0)
        if (!obj.isInstancedMesh) continue
        obj.getMatrixAt(i, matrix)
        const angle = Math.atan2(matrix.elements[12], -matrix.elements[14])
        left = Math.min(angle, left)
        right = Math.max(angle, right)
      }
    })
    assert.ok(left < -1.38 && right > 1.38)
    assert.ok(calls <= 6 && triangles <= 25000)
    return triangles
  }
  assert.ok(stats(phone) < stats(desktop))
  const landmarks = city => city.getObjectByName('Manhattan landmarks').geometry.attributes.position.array
  assert.deepEqual(landmarks(phone), landmarks(desktop))
})

test('the eight glass faces of One WTC taper between two squares below the 541 m beacon', () => {
  const city = createManhattan({}, river)
  const geometry = city.getObjectByName('Manhattan landmarks').geometry
  assert.equal(city.position.y + geometry.boundingBox.max.y, river + 541)
  const lights = city.children.find(obj => obj.isPoints).geometry.attributes
  let beacon = false
  for (let i = 0; i < lights.position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(lights.position, i)
    if (p.x === -90 && p.z === -1480 && p.y === 541) beacon = lights.lamp.getX(i) === 2
  }
  assert.ok(beacon, 'the spire needs a red aviation beacon')
  const { position, normal, building } = geometry.attributes
  const faces = new Set(), base = new Set(), roof = new Set()
  for (let i = 0; i < position.count; i++) {
    if (building.getX(i) !== 4 || building.getW(i) !== 356) continue
    const p = new THREE.Vector3().fromBufferAttribute(position, i)
    const n = new THREE.Vector3().fromBufferAttribute(normal, i)
    assert.ok(n.dot(p.clone().sub(new THREE.Vector3(-90, p.y, -1480))) > 0, 'outward normal')
    faces.add(n.toArray().join())
    if (p.y === 59) base.add(p.toArray().join())
    if (p.y === 415) roof.add(p.toArray().join())
  }
  assert.equal(faces.size, 8)
  assert.equal(base.size, 4)
  assert.equal(roof.size, 4)
})

test('closer neighborhoods leave the glass tower and both Art Deco crowns visible', () => {
  const city = createManhattan({}, river)
  city.updateMatrixWorld(true)
  const meshes = city.children.filter(object => object.isMesh)
  const eye = new THREE.Vector3(0, 1.62, 0)
  for (const [x, depth, height] of [
    [-90, 1480, 190], [-90, 1480, 540], [-1320, 2290, 320], [-1020, 2210, 270],
  ]) {
    const direction = new THREE.Vector3(x, river + height, -depth).sub(eye).normalize()
    const [hit] = new THREE.Raycaster(eye, direction).intersectObjects(meshes)
    assert.ok(hit && Math.abs(hit.point.z + depth) < 40, `blocked view of ${x}, ${depth}, ${height}`)
  }
})

test('city batches trim only invisible towers and expand for the next camera without buffer changes', () => {
  const city = createManhattan({}, river, true)
  city.updateMatrixWorld()
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  const districts = city.children.filter(mesh => mesh.isInstancedMesh).map(mesh => {
    const bounds = Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      return mesh.geometry.boundingBox.clone().applyMatrix4(matrix)
    })
    return { mesh, bounds, version: mesh.instanceMatrix.version }
  })
  const total = districts.reduce((n, district) => n + district.mesh.count, 0)
  const camera = new THREE.PerspectiveCamera(64, 390/844, 6, 16000)
  function validate() {
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    let drawn = 0
    for (const { mesh, bounds, version } of districts) {
      mesh.onBeforeRender(null, null, camera)
      drawn += mesh.count
      assert.equal(mesh.instanceMatrix.version, version)
      assert.ok(mesh.count <= bounds.length)
      for (let i = mesh.count; i < bounds.length; i++) {
        assert.equal(frustum.intersectsBox(bounds[i]), false, 'discarded a potentially visible tower')
      }
    }
    return drawn
  }
  camera.position.set(-1.48, 1.62, .74)
  camera.rotation.set(-.18, .2, 0, 'YXZ')
  const phone = validate()
  assert.ok(phone > 0 && phone < total / 2)
  for (const aspect of [390/844, 1440/900, 844/390]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    camera.position.set(7, 1.62, 3)
    for (const yaw of [-1.2, -.4, .2, .9, 1.5]) {
      camera.rotation.set(-.05, yaw, 0, 'YXZ')
      validate()
    }
  }
  // The reflection target uses a much wider, off-axis projection.
  camera.position.set(0, 2*river - 1.62, 0)
  camera.rotation.set(0, 0, 0)
  camera.projectionMatrix.makePerspective(-510,510,159,6,300,8200)
  assert.ok(validate() > phone)
})
