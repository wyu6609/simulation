import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { bedroom } from '../src/bedroomLayout.js'
import { layout } from '../src/entryLayout.js'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'
import { lightApartment } from '../src/lighting.js'

function apartment(compact) {
  const scene = new THREE.Scene(), fixtures = createFixtures()
  createInterior(scene, undefined, undefined, fixtures)
  const renderer = { shadowMap: {} }
  const update = lightApartment(scene, renderer, compact, fixtures)
  const sun = scene.children.find(o => o.isDirectionalLight && o.castShadow)
  scene.updateMatrixWorld()
  sun.shadow.updateMatrices(sun)
  return { scene, fixtures, renderer, sun, update }
}

const noon = { day: 1, night: 0, clouds: 0, rain: 0, fog: 0, snow: 0 }

test('cached desktop and mobile sun maps cover the actual wall and floor vertices', () => {
  for (const compact of [false, true]) {
    const { sun, renderer, scene } = apartment(compact)
    assert.equal(renderer.shadowMap.autoUpdate, false)
    assert.equal(renderer.shadowMap.needsUpdate, true)
    assert.equal(sun.shadow.mapSize.x, compact ? 1024 : 2048)
    assert.equal(sun.shadow.mapSize.y, sun.shadow.mapSize.x)
    const p = new THREE.Vector3()
    for (const name of ['Apartment', 'Walnut floor']) {
      const coords = scene.getObjectByName(name).geometry.attributes.position
      for (let i = 0; i < coords.count; i++) {
        p.fromBufferAttribute(coords, i).project(sun.shadow.camera)
        assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
          `${name} vertex ${i} outside the shadow camera at ${p.toArray()}`)
      }
    }
  }
})

test('room light follows lamps and weather without a shadow redraw or shader rebuild', () => {
  const { scene, sun, renderer, fixtures, update } = apartment(false)
  const uniforms = (name, shader) => {
    const program = { ...shader, uniforms: {} }
    scene.getObjectByName(name).material.onBeforeCompile(program)
    assert.match(program.vertexShader, /vRoom = vec4/)
    assert.match(program.fragmentShader, /texture2D\(roomLight/)
    return program.uniforms
  }
  const walls = uniforms('Apartment', THREE.ShaderLib.lambert)
  const floor = uniforms('Walnut floor', THREE.ShaderLib.phong)
  assert.equal(floor.roomLight.value, walls.roomLight.value)
  assert.equal(floor.lampPower.value, walls.lampPower.value)
  const { data, width } = walls.roomLight.value.image
  assert.ok(data.byteLength <= 128 * 1024)
  const texel = (x, z) => {
    const i = Math.floor((x + 4) * width / 14), j = Math.floor((z + 0.5) * width / 14)
    return data.slice((width * j + i) * 4, (width * j + i + 1) * 4)
  }
  const corner = texel(bedroom.right, bedroom.back)
  assert.ok(corner[0] > 220 && corner[1] > 220)
  assert.equal(texel(bedroom.left, 2.9)[1], 0, 'open bedroom doorway')
  assert.ok(texel(layout.exitX, layout.exitWall - 1.06)[2] > 250)
  assert.equal(texel(4.2, bedroom.back - 0.01)[2], 0, 'no hall light through the bedroom wall')
  assert.equal(texel(5.026, 5.3)[2], 0, 'no hall light behind the bathroom switch')
  assert.equal(texel(6.06, 4.36)[3], 0, 'no bedside glow in the bathroom')
  for (const name of ['Cat feeding station', 'Litter trays']) {
    assert.notEqual(scene.getObjectByName(name).material, scene.getObjectByName('Apartment').material)
  }
  renderer.shadowMap.needsUpdate = false
  update(noon)
  const clear = sun.intensity
  for (const weather of ['rain', 'fog', 'snow', 'clouds']) {
    update({ ...noon, [weather]: 1 })
    assert.ok(sun.intensity > 0 && sun.intensity < clear * 0.1)
  }
  assert.deepEqual(walls.lampPower.value.toArray(), [1, 1, 1])
  fixtures.toggle('bedLeft')
  update({ ...noon, day: 0, night: 1 })
  assert.ok(sun.intensity < clear * 0.25)
  assert.deepEqual(walls.lampPower.value.toArray(), [1, 0, 1])
  fixtures.toggle('bedLeft')
  fixtures.toggle('reading')
  update(noon)
  assert.deepEqual(walls.lampPower.value.toArray(), [0, 1, 1])
  assert.equal(renderer.shadowMap.needsUpdate, false)
})

test('kitchen diffuser lights the work surface, not the ceiling behind it', () => {
  const { scene, fixtures, update } = apartment(false)
  const kitchen = scene.getObjectByName('Kitchen ceiling downlight')
  assert.ok(kitchen.isSpotLight)
  const direction = kitchen.target.position.clone().sub(kitchen.position).normalize()
  const inCone = (x, y, z) => new THREE.Vector3(x, y, z).sub(kitchen.position).normalize().dot(direction) >= Math.cos(kitchen.angle)
  assert.ok(inCone(0, 0.92, 5.8))
  assert.ok(inCone(2, 0.92, 6.9))
  assert.ok(!inCone(0, 2.85, 5.8))
  assert.ok(!inCone(0.7, 2.85, 5.8))
  update(noon)
  assert.ok(kitchen.intensity > 1)
  update({ ...noon, day: 0, night: 1 })
  assert.ok(kitchen.intensity > 3)
  fixtures.toggle('kitchen')
  update(noon)
  assert.equal(kitchen.intensity, 0)
})
