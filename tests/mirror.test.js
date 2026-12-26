import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createMirror, mirrorInSight } from '../src/mirror.js'
import { createPlayerBody } from '../src/player/body.js'

test('the bathroom mirror is occluded in the bedroom and outside the foyer sightline', () => {
  assert.equal(mirrorInSight({ x: 0, z: 1.63 }), false)
  assert.equal(mirrorInSight({ x: 5.45, z: 3.8 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 7.12 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 5.06 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 5.99 }), true)
  assert.equal(mirrorInSight({ x: 5.4, z: 6.32 }), true)
})

test('the pocket panel only obscures the mirror when it crosses the foyer sightline', () => {
  const hall = { x: 4.02, z: 5.7 }
  assert.ok(mirrorInSight(hall, { edge: 5.9 }))
  assert.ok(!mirrorInSight(hall, { edge: 5.53 }))
  assert.ok(!mirrorInSight(hall, { closed: true }))
  assert.ok(mirrorInSight({ x: 5.74, z: 5.87 }, { closed: true, edge: 5.47 }))
})

function fixture(touch) {
  const scene = new THREE.Scene()
  const glass = new THREE.Group()
  glass.name = 'Tub slider'
  scene.add(glass)
  const pocket = { edge: 6.4075 }, lights = { revision: 0 }
  const mirror = createMirror(scene, touch, pocket, lights)
  const surface = scene.getObjectByName('Vanity mirror')
  const eye = new THREE.Vector3(5.74, 1.62, 5.87)
  const facing = new THREE.Quaternion()
  const previous = {}
  let target = previous, passes = 0, prepared = 0
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(next) { target = next },
    render() {
      assert.notEqual(target, previous)
      assert.equal(surface.visible, false)
      passes++
    },
  }
  function draw(now, visible = true) {
    const before = passes
    const rendered = mirror.render(renderer, eye, visible, () => prepared++, now, facing)
    assert.equal(rendered, passes > before)
    assert.equal(surface.visible, visible)
    assert.equal(prepared, passes)
    assert.equal(target, previous)
    return rendered
  }
  return { scene, glass, pocket, lights, mirror, eye, facing, renderer, draw }
}

test('preparing Safe Mode glass does not take a capture or replace the live target',()=>{
  const {scene,mirror,renderer,draw}=fixture(true)
  scene.userData.tier=0
  renderer.outputColorSpace=THREE.SRGBColorSpace
  const prior=renderer.getRenderTarget()
  mirror.prepareOutput(renderer)
  const material=mirror.surface.material
  const version=material.version
  assert.equal(material.toneMapped,false)
  assert.equal(renderer.getRenderTarget(),prior)
  assert.ok(draw(5))
  assert.equal(material.version,version)
  scene.userData.tier=1
  mirror.invalidate()
  assert.ok(draw(100))
  assert.equal(material.toneMapped,true)
})

test('parked reflections refresh at 15 Hz on touch and 30 Hz on desktop', () => {
  for (const touch of [true, false]) {
    const { draw } = fixture(touch)
    const interval = touch ? 4 : 2
    for (let i = 0; i < 120; i++)
      assert.equal(draw(i * 1000 / 60), i % interval === 0)
  }
})

test('the desktop mirror follows movement on the next frame', () => {
  const { eye, facing, draw } = fixture(false)
  assert.ok(draw(0))
  assert.ok(!draw(1))
  eye.x += 0.015
  assert.ok(draw(2))
  facing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.04)
  assert.ok(draw(3))
})

test('mobile mirror movement is capped while scene changes refresh immediately', () => {
  const { glass, pocket, lights, mirror, eye, facing, renderer, draw } = fixture(true)
  assert.ok(draw(0))
  eye.x += 0.015
  assert.ok(!draw(2))
  facing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.04)
  assert.ok(!draw(3))
  pocket.edge -= 0.1
  assert.ok(draw(4))
  lights.revision++
  assert.ok(draw(5))
  glass.position.x += 0.01
  assert.ok(draw(6))
  assert.ok(!draw(7, false))
  assert.ok(draw(8))
  assert.ok(!draw(9))
  mirror.invalidate()
  assert.ok(draw(10))
  renderer.shadowMap = { needsUpdate: true }
  assert.ok(draw(11))
})

test('a moving mobile vanity uses up to 30 passes per second at native and high refresh rates', () => {
  for (const hz of [20, 30, 60, 120]) {
    const { draw, eye, facing } = fixture(true)
    const up = new THREE.Vector3(0, 1, 0)
    let count = 0
    for (let i = 0; i < hz; i++) {
      if (i < hz / 2) eye.z += 0.001
      else facing.setFromAxisAngle(up, i / hz)
      if (draw(Math.round(i * 1000 / hz))) count++
    }
    assert.equal(count, Math.min(30, hz))
  }
})

test('a failed reflection restores the previous render target and retries immediately', () => {
  const { renderer, draw } = fixture(true)
  const initial = renderer.getRenderTarget()
  const render = renderer.render
  renderer.render = (...args) => { render(...args); throw Error('interrupted') }
  assert.throws(() => draw(0), /interrupted/)
  assert.equal(renderer.getRenderTarget(), initial)
  renderer.render = render
  assert.ok(draw(1))
})

test('mirror tracks the eye and reveals the walking player without obstructing first person', () => {
  const scene = new THREE.Scene()
  const mirror = createMirror(scene, true)
  const surface = scene.getObjectByName('Vanity mirror')
  const body = createPlayerBody(scene)
  const eye = new THREE.PerspectiveCamera()
  eye.rotation.y = -Math.PI / 2
  assert.equal(surface.position.z, 5.87)
  const state = { walking: true, gait: { steps: 0, pace: 0, stride: 0 }, player: { x: 5.6, z: 5.87 } }
  let passes = 0
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget() {},
    render(world, camera) {
      passes++
      assert.equal(surface.visible, false)
      assert.ok(Math.abs(camera.position.x + eye.position.x - 2 * surface.position.x) < 1e-6)
      camera.updateMatrixWorld()
      const center = surface.position.clone().project(camera)
      assert.ok(Math.hypot(center.x, center.y) < 1e-6, 'mirror stays aligned at oblique angles')
      assert.ok(Math.abs(center.z + 1) < 1e-6, 'glass clips geometry behind it')
      assert.ok(camera.layers.test(world.getObjectByName('Left hand').layers))
      const head = world.getObjectByName('Player head')
      assert.ok(head.children.length)
      head.traverse((part) => {
        assert.equal(camera.layers.test(part.layers), true)
        assert.equal(eye.layers.test(part.layers), false)
      })
    },
  }
  for (const z of [5.87, 6.2]) {
    state.player.z = z
    eye.position.set(5.6, 1.62, z)
    body(eye, state, 0, 1 / 60)
    mirror.render(renderer, eye.position, true)
    assert.equal(surface.visible, true)
  }
  mirror.render(renderer, eye.position, false)
  assert.equal(passes, 2)
  assert.equal(surface.visible, false)
})

test('cropped vanity preserves full-resolution texel positions at arbitrary view angles', () => {
  const main = new THREE.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  const frustum = new THREE.Frustum()
  const matrix = new THREE.Matrix4()
  const world = new THREE.Vector3(), pixel = new THREE.Vector3()
  for (const touch of [true, false]) {
    const scene = new THREE.Scene()
    const mirror = createMirror(scene, touch)
    const { x, y, z } = mirror.surface.position
    const size = touch ? 384 : 640
    let target, stored, visible = 0, cropped = 0
    const renderer = {
      getRenderTarget: () => null,
      setRenderTarget(t) { target = t },
      render(scene, reflected) {
        stored = target
        const rect = target.viewport
        if (target.scissorTest) cropped++
        assert.equal(target.width, size)
        assert.ok(rect.equals(target.scissor))
        reflected.updateMatrixWorld()
        for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) {
          const u = i / 32, v = j / 32
          world.set(x, y + (v - 0.5) * 1.1, z - (u - 0.5) * 1.21)
          if (!frustum.containsPoint(world)) continue
          visible++
          pixel.copy(world).project(reflected)
          assert.ok(Math.abs(pixel.x) <= 1.000001 && Math.abs(pixel.y) <= 1.000001)
          assert.ok(Math.abs(rect.x + (1 + pixel.x) * rect.z / 2 - u * size) < 1e-6)
          assert.ok(Math.abs(rect.y + (1 + pixel.y) * rect.w / 2 - v * size) < 1e-6)
        }
      },
    }
    let now = 0
    for (const aspect of [390 / 844, 844 / 390, 1.6]) {
      main.aspect = aspect
      main.updateProjectionMatrix()
      for (const dx of [0.68, 1.12, 1.73]) {
        main.position.set(x - dx, 1.62, z + 0.12)
        for (const yaw of [-0.72, 0, 0.31]) for (const pitch of [-0.56, 0, 0.33]) {
          main.rotation.set(pitch, yaw - Math.PI / 2, 0, 'YXZ')
          main.updateMatrixWorld()
          frustum.setFromProjectionMatrix(matrix.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse))
          const seen = mirror.visible(main.position, frustum)
          mirror.render(renderer, main.position, seen, null, now += 100, main.quaternion)
          if (seen && pitch === 0 && yaw === 0 && aspect < 1 && dx < 1)
            assert.ok(stored.viewport.z < size / 2)
        }
      }
    }
    assert.ok(visible > 1000 && cropped > 12)
  }
})

test('a fast turn refreshes newly exposed vanity texels before the normal mobile deadline', () => {
  const main = new THREE.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  main.position.set(6.12, 1.62, 5.87)
  const mirror = createMirror(new THREE.Scene(), true)
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, render() {} }
  function draw(yaw, now) {
    main.rotation.y = -Math.PI / 2 + yaw
    main.updateMatrixWorld()
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse))
    assert.ok(mirror.visible(main.position, frustum))
    return mirror.render(renderer, main.position, true, null, now, main.quaternion)
  }
  assert.ok(draw(0, 0))
  assert.ok(!draw(0.005, 10))
  assert.ok(draw(0.47, 20))
  assert.ok(!draw(-0.41, 30))
})

test('safe mode paces reflections without delaying scene changes or newly exposed pixels', () => {
  const { scene, eye, draw, mirror, lights } = fixture(true)
  scene.userData.tier = 0
  for (let i = 0; i < 60; i++) {
    if (i >= 30) eye.z += 0.001
    assert.equal(draw(i * 1000 / 60), i % (i < 30 ? 6 : 3) === 0)
  }
  lights.revision++
  assert.ok(draw(990))
  const camera = new THREE.PerspectiveCamera(64, 390 / 844)
  camera.position.copy(eye)
  function turn(yaw, now) {
    camera.rotation.y = -Math.PI / 2 + yaw
    camera.updateMatrixWorld()
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    assert.ok(mirror.visible(eye, frustum))
    return draw(now)
  }
  assert.ok(turn(0, 991), 'tier change replaces the full-size backing store')
  assert.equal(mirror.surface.material.map.image.width, 256)
  assert.ok(!turn(0.005, 992))
  assert.ok(turn(0.51, 993))
  scene.userData.tier = 2
  assert.ok(turn(0.51, 994))
  assert.equal(mirror.surface.material.map.image.width, 384)
})

test('the pocket panel crops the reflected viewport and reopening restores the whole mirror', () => {
  const { eye, renderer, mirror, pocket, draw } = fixture(true)
  eye.set(4, 1.62, 5.9)
  const camera = new THREE.PerspectiveCamera(65, 1.5)
  camera.position.copy(eye)
  camera.rotation.y = -Math.PI / 2
  camera.updateMatrixWorld()
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  let target
  const render = renderer.render
  renderer.render = () => { target = renderer.getRenderTarget(); render() }
  pocket.edge = 5.92
  assert.ok(mirror.visible(eye, frustum))
  assert.ok(draw(0))
  assert.ok(target.viewport.x > target.width * 0.3 && target.viewport.x < target.width * 0.45)
  assert.equal(target.viewport.x + target.viewport.z, target.width)
  pocket.edge = 6.4075
  assert.ok(mirror.visible(eye, frustum))
  assert.ok(draw(1))
  assert.equal(target.viewport.z, target.width)
})

test('distant phone reflections reuse a quarter of the texture and restore full detail in the foyer', () => {
  const { scene, mirror, renderer, eye, draw, lights } = fixture(true)
  scene.userData.tier = 0
  const main = new THREE.PerspectiveCamera(64, 390 / 844, .018, 48)
  const frustum = new THREE.Frustum()
  const map = mirror.surface.material.map
  const look = (x, now) => {
    eye.x = x
    main.position.copy(eye)
    main.lookAt(mirror.surface.position)
    main.updateMatrixWorld()
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse))
    assert.ok(mirror.visible(eye, frustum))
    return draw(now)
  }
  const record = renderer.render
  renderer.render = (_, reflected) => {
    record()
    const target = renderer.getRenderTarget(), rect = target.viewport
    reflected.updateMatrixWorld()
    assert.equal(target.texture, map)
    assert.equal(target.width, 256)
    assert.ok(rect.z <= map.repeat.y * target.width + 1)
    for (const uv of [[0, 0], [.4, .75], [1, 1]]) {
      const [u, v] = uv
      const world = mirror.surface.position.clone()
      world.y += (v - .5) * 1.1
      world.z += (u - .5) * 1.21
      const pixel = world.project(reflected)
      const tx = map.offset.x + map.repeat.x * u
      const ty = map.repeat.y * v
      assert.ok(Math.abs(rect.x + (1 + pixel.x) * rect.z / 2 - tx * target.width) < 1e-6)
      assert.ok(Math.abs(rect.y + (1 + pixel.y) * rect.w / 2 - ty * target.height) < 1e-6)
    }
  }
  assert.ok(look(0, 0))
  assert.equal(map.repeat.y, .5)
  assert.ok(!look(.04, 60))
  assert.ok(look(.09, 150))
  lights.revision++
  assert.ok(look(.1, 151))
  assert.ok(!look(2.7, 152), 'walking in the transition band does not resize')
  assert.ok(look(3.1, 153), 'regain full quality immediately')
  assert.equal(map.repeat.y, 1)
  assert.ok(!look(2.7, 154))
  assert.equal(map.repeat.y, 1)
  assert.ok(look(2.4, 155))
  assert.equal(map.repeat.y, .5)
})

test('phone vanity reuses a straight hall approach but follows turns, strafes and close motion', () => {
  for (const [tier, step] of [[0, 50], [2, 34]]) {
    const { scene, draw, eye, facing } = fixture(true)
    scene.userData.tier = tier
    eye.x = 4.15
    assert.ok(draw(0))
    eye.x += .05
    assert.ok(!draw(step))
    eye.z += .03
    assert.ok(draw(step + 1))
    eye.x += .05
    assert.ok(!draw(2 * step + 1))
    facing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), .1)
    assert.ok(draw(2 * step + 2))
    eye.x = 4.95
    assert.ok(draw(3 * step + 2))
    eye.x += .04
    assert.ok(draw(4 * step + 2))
    eye.x += .04
    assert.ok(draw(5 * step + 2))
  }
  const { scene, draw, eye } = fixture(true)
  scene.userData.tier = 3
  eye.x = 4
  assert.ok(draw(0))
  eye.x += .05
  assert.ok(draw(34))
})

test('the distant reflected face shares the original vertices and restores all detail in the bathroom', () => {
  const { scene, eye, renderer, draw } = fixture(true)
  const pose = createPlayerBody(scene)
  pose.prepareHead()
  const face = scene.getObjectByName('Player head').children[0].children[0]
  const geometry = face.geometry
  const full = geometry.drawRange.count
  let stamp = 0
  const render = renderer.render
  renderer.render = (world, camera) => {
    render()
    face.onBeforeRender(renderer, scene, camera)
  }
  for (const [tier, x, distant] of [[2,4,true],[2,5.2,false],[0,4.4,true],[3,4.4,false]]) {
    scene.userData.tier = tier
    eye.x = x
    assert.ok(draw(stamp += 200))
    assert.equal(face.geometry,geometry)
    assert.equal(geometry.drawRange.start,distant ? full : 0)
    if (distant) assert.ok(geometry.drawRange.count > 0 && geometry.drawRange.count < full / 2)
    else assert.equal(geometry.drawRange.count,full)
  }
  for (const vertex of geometry.index.array) assert.ok(vertex < geometry.attributes.position.count)
})

test('only the static edge-on medicine cabinet slows down in the hallway', () => {
  const { scene, mirror, eye } = fixture(true)
  scene.userData.tier = 2
  eye.x = 4.5
  const reserve = (now, swinging = false) => mirror.reserveCabinetPass(now, false, swinging, eye)
  assert.ok(reserve(0))
  assert.ok(!reserve(70))
  assert.ok(reserve(71,true))
  assert.ok(reserve(205))
  eye.x = 5.2
  assert.ok(reserve(275))
})

test('overloaded Safe Mode shares recovery across mirrors without delaying changes', () => {
  const { scene, mirror, eye, draw, lights } = fixture(true)
  Object.assign(scene.userData,{tier:0,constrained:true})
  const small = now => mirror.reserveCabinetPass(now,false,false,eye)
  assert.ok(small(0))
  assert.ok(draw(0))
  assert.ok(!small(110))
  assert.ok(!draw(110))
  assert.ok(draw(130))
  assert.ok(!small(140))
  lights.revision++
  assert.ok(draw(141))
  assert.ok(small(233))
  assert.ok(!draw(233))
  assert.ok(draw(390))
  assert.ok(!draw(510))
  scene.userData.constrained = false
  assert.ok(draw(511))
  scene.userData.constrained = true
  mirror.invalidate()
  assert.ok(small(512))
  assert.ok(draw(512))
})
