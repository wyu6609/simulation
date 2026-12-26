import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'
import { createRefrigerator, fridge } from '../src/refrigerator.js'
import { lightApartment } from '../src/lighting.js'
import { mobileRoom } from '../src/mobileRoom.js'

function compile(material) {
  const shader = { ...THREE.ShaderLib.physical, uniforms:{}, defines:material.defines }
  material.onBeforeCompile(shader)
  return shader
}

test('mobile lighting preserves bounce, appliance power and every light in reach', () => {
  const scene = new THREE.Scene(), fixtures = createFixtures()
  createInterior(scene,undefined,undefined,fixtures)
  const unit = createRefrigerator(scene)
  lightApartment(scene,{ shadowMap:{} },true,fixtures)
  const configure = mobileRoom(scene)
  const points = scene.children.filter(o => o.isPointLight)
  assert.equal(points.length,1)
  const [monitor] = points
  assert.ok(monitor.distance > 0)
  const batches = []
  scene.traverse(mesh => {
    if (['Kitchen','Island','Granite counters','Subway tile','Walnut floor',
      'Door panel and stocked bins','Refrigerator shell and freezer'].includes(mesh.name)) batches.push(mesh)
  })
  assert.equal(batches.length,8)
  configure(true)
  for (const mesh of batches) {
    if (mesh.material.clearcoat > 0) {
      assert.ok(!mesh.material.clearcoatNormalMap && !mesh.material.normalMap,mesh.name)
    }
    const {fragmentShader:source,uniforms} = compile(mesh.material)
    assert.ok(source.includes('float projected = mix'),mesh.name)
    assert.ok(source.includes('if (dotNL <= 0.) return;'),mesh.name)
    assert.ok(source.includes('NUM_SPOT_LIGHTS > 0'),mesh.name)
    assert.equal(source.includes('NUM_POINT_LIGHTS > 0'),mesh.name === 'Walnut floor',mesh.name)
    if (unit.root.getObjectById(mesh.id)) assert.equal(uniforms.fridgePower,unit.light)
    else assert.ok(uniforms.bounceMap,mesh.name)
  }
  const front = { x:fridge.x, z:fridge.z-1.23, yaw:Math.PI }
  assert.ok(unit.toggle(front))
  for (let i=0;i<=6;i++) {
    unit.update(i ? .1 : 0,front)
    scene.updateMatrixWorld(true)
    for (const mesh of batches) {
      if (mesh.name === 'Walnut floor') continue
      const bounds = new THREE.Box3().setFromObject(mesh)
      assert.ok(bounds.distanceToPoint(monitor.position) > monitor.distance,mesh.name)
    }
  }
  assert.equal(unit.progress,1)
  const version = batches[0].material.version
  configure(true)
  assert.equal(batches[0].material.version,version)
  configure(false)
  for (const mesh of batches) {
    assert.ok(compile(mesh.material).fragmentShader.includes('#include <lights_physical_pars_fragment>'))
    assert.equal(mesh.material.defines.MOBILE_ROOM,undefined)
  }
})

test('foreground depth ordering restores the original order and leaves alpha surfaces alone', () => {
  const scene = new THREE.Scene()
  const parts = ['Portfolio','Vanity mirror','Cabinet mirror','Apartment','Subway tile'].map(name => {
    const mesh = new THREE.Mesh()
    mesh.name = name
    mesh.renderOrder = 7
    scene.add(mesh)
    return mesh
  })
  parts.at(-1).material.transparent = true
  const configure = mobileRoom(scene)
  configure(true)
  assert.deepEqual(parts.map(m=>m.renderOrder),[-2,-2,-2,4,7])
  configure(false)
  assert.ok(parts.every(m=>m.renderOrder===7))
})
