import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCabinetDoor } from '../src/cabinetDoor.js'
import { createInterior } from '../src/interior.js'
import { aimMirror, createMirror } from '../src/mirror.js'
import { createPocket } from '../src/pocket.js'
import { createVisibility } from '../src/visibility.js'

test('the medicine cabinet opens over the counter and can be closed by targeting the shelves', () => {
  const scene = new THREE.Scene()
  const mirror = createMirror(scene, false)
  const cabinet = createCabinetDoor(scene, false, mirror)
  const door = scene.getObjectByName('Medicine cabinet')
  assert.equal(door.children.length, 3, 'one panel, one trim batch and one mirror')
  const player = { x: 6.37, y: 1.62, z: 6.04, yaw: -0.675, pitch: 0 }
  assert.equal(cabinet.nearby({ ...player, x: 5 }), null)
  assert.equal(cabinet.nearby({ ...player, yaw: Math.PI }), null)
  assert.equal(cabinet.nearby(player).label, 'Open cabinet')
  cabinet.toggle()
  for (let i = 0; i < 30; i++) {
    cabinet.update(1 / 60, false)
    // Check the actual moving vertices, not the empty space between hinges and handle.
    const bounds = new THREE.Box3().setFromObject(door, true)
    assert.ok(bounds.min.x > 6.73 && bounds.max.x < 7.246)
    assert.ok(bounds.min.y > 1.14 && bounds.max.y < 2.15)
  }
  assert.ok(door.rotation.y > 1.5)
  assert.equal(cabinet.nearby(player).label, 'Close cabinet')
  cabinet.toggle()
  cabinet.update(1 / 60, true)
  assert.equal(door.rotation.y, 0)
})

test('the cabinet stays solid through the open bathroom doorway in both directions', () => {
  const scene = new THREE.Scene()
  const pocket = createPocket()
  createInterior(scene, undefined, pocket)
  const mirror = createMirror(scene, true, pocket)
  const cabinet = createCabinetDoor(scene, true, mirror)
  const { apply } = createVisibility(scene, { solids: [] }, new THREE.Group(), pocket)
  const camera = new THREE.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  const door = scene.getObjectByName('Medicine cabinet')
  const pane = scene.getObjectByName('Cabinet mirror')
  const renderer = {
    shadowMap: { needsUpdate: false },
    getRenderTarget: () => null, setRenderTarget() {},
    render() { assert.ok(door.visible, 'the solid door must also be present in reflections') },
  }
  let now = 0
  function look(x) {
    now += 100
    camera.position.set(x, 1.62, 6.02)
    camera.lookAt(6.98, 1.64, 5.315)
    const frustum = apply(camera)
    const inMirror = mirror.visible(camera.position, frustum)
    cabinet.render(renderer, camera.position, frustum, apply, now)
    assert.equal(door.visible, !pocket.closed, `solid door at x=${x}`)
    assert.equal(pane.visible, !pocket.closed && door.rotation.y === 0, `outer mirror at x=${x}`)
    mirror.render(renderer, camera.position, inMirror, apply, now, camera.quaternion)
  }
  for (const x of [3.97, 4.93, 4.97, 5.6]) look(x)
  cabinet.toggle()
  cabinet.update(1, true)
  for (const x of [5.6, 4.97, 4.93, 4.4]) look(x)
  pocket.toggle(camera.position)
  pocket.update(1, camera.position)
  assert.ok(pocket.closed)
  look(4.4)
})

test('mobile mirrors share one pass per frame without starving the cabinet or hiding the glass', () => {
  for (const hz of [15, 20, 30, 60, 120]) {
    const scene = new THREE.Scene()
    const mirror = createMirror(scene, true)
    const cabinet = createCabinetDoor(scene, true, mirror)
    const pane = scene.getObjectByName('Cabinet mirror')
    const eye = new THREE.Vector3(6.37, 1.62, 6.04)
    const frustum = { intersectsBox: () => true }
    const renderer = {
      shadowMap: { needsUpdate: false },
      getRenderTarget: () => null, setRenderTarget() {}, render() {},
    }
    let vanity = 0, small = 0
    function draw(i, front = true) {
      const now = i * 1000 / hz
      eye.z += 0.0005
      const a = cabinet.render(renderer, eye, frustum, () => {}, now)
      const b = mirror.render(renderer, eye, true, () => {}, now)
      assert.ok(mirror.surface.visible)
      assert.equal(pane.visible, front)
      if (a) small++
      if (b) vanity++
      return Number(a) + Number(b)
    }
    assert.equal(draw(0), 2, 'both faces need an initial image')
    for (let i = 1; i < hz * 2; i++) assert.ok(draw(i) <= 1)
    assert.ok(small >= Math.min(hz, 30) - 1 && small <= 30, 'cabinet is updated regularly')
    assert.ok(vanity >= Math.min(hz, 60) - 1 && vanity <= 60, 'vanity gets the larger share')
    mirror.invalidate()
    assert.equal(draw(hz * 2), 2, 'resume refreshes both images')
    cabinet.toggle()
    cabinet.update(0.016, true)
    assert.equal(draw(hz * 2 + 1, false), 1, 'only the vanity reflects when the back is facing us')
    const back = pane.parent.children[0]
    assert.ok(back.visible && back.material.isMeshLambertMaterial)
    assert.equal(back.material.color.getHex(), 0xffffff)
    assert.equal(back.material.map, null)
    cabinet.toggle()
    cabinet.update(0.016, true)
    assert.equal(draw(hz * 2 + 2), 2, 'the outside mirror returns immediately')
  }
})

test('the swinging mirror projects both edges to the render target at oblique angles', () => {
  const camera = new THREE.PerspectiveCamera()
  for (const yaw of [0, 0.27, 0.64, 1.2, Math.PI + 1.52]) {
    const center = new THREE.Vector3(7, 1.6, 5.5)
    const eye = center.clone().add(new THREE.Vector3(Math.sin(yaw), 0.14, Math.cos(yaw)))
    const horizontal = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    eye.addScaledVector(horizontal, 0.32)
    assert.ok(aimMirror(camera, eye, ...center.toArray(), yaw, 0.23, 0.48))
    camera.updateMatrixWorld()
    for (const sign of [-1, 1]) {
      const point = center.clone().addScaledVector(horizontal, sign * 0.23).project(camera)
      assert.ok(Math.abs(point.x + sign) < 1e-6 && Math.abs(point.z + 1) < 1e-6)
    }
  }
})

test('the cabinet skips handle-only views and refreshes resized glass on the very next frame', () => {
  const scene = new THREE.Scene()
  const cabinet = createCabinetDoor(scene, true, createMirror(scene, true))
  const eye = new THREE.Vector3(6.37, 1.62, 6.04)
  const pane = scene.getObjectByName('Cabinet mirror')
  const frustum = new THREE.Frustum()
  // The handle extends past z=5.34 but the closed glass is at z=5.325.
  frustum.planes[0].setComponents(0, 0, 1, -5.34)
  const renderer = {
    shadowMap: { needsUpdate: false },
    getRenderTarget: () => null, setRenderTarget() {}, render() {},
  }
  const draw = now => cabinet.render(renderer, eye, frustum, () => {}, now)
  assert.ok(!draw(0))
  assert.equal(pane.material.map, null)
  frustum.planes[0].constant = -5.32
  let now = 1
  for (const [tier, width] of [[0, 96], [1, 128], [2, 160], [0, 96]]) {
    scene.userData.tier = tier
    assert.ok(draw(now++))
    assert.equal(pane.material.map.image.width, width)
    assert.equal(pane.material.map.image.height, 2 * width)
    assert.ok(!draw(now++))
  }
})

test('the jamb hides the edge-on cabinet glass from the refrigerator before a texture is needed', () => {
  const scene = new THREE.Scene()
  const pocket = { edge: 6.4075 }
  const mirror = createMirror(scene, true, pocket)
  const cabinet = createCabinetDoor(scene, true, mirror)
  const pane = scene.getObjectByName('Cabinet mirror')
  const eye = new THREE.Vector3(-2.75, 1.62, 5.5)
  const renderer = {
    shadowMap: { needsUpdate: false },
    getRenderTarget: () => null, setRenderTarget() {}, render() {},
  }
  const draw = now => cabinet.render(renderer, eye, {}, () => {}, now)
  assert.ok(!draw(0))
  assert.equal(pane.material.map, null)
  eye.z = 6.1
  assert.ok(draw(1))
  assert.ok(pane.visible)
  assert.ok(!draw(100))
  assert.ok(pane.visible, 'retain the last image while throttled')
  pocket.edge = 5.47
  assert.ok(!draw(101))
  assert.ok(!pane.visible)
  pocket.edge = 6.4075
  assert.ok(draw(102), 'a newly visible face refreshes right away')
})
