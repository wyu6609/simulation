import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { windowRect, createWindowPass } from '../src/sky/view.js'
import { riverCapture, hudson } from '../src/sky/river.js'
import { createWaterfront } from '../src/sky/waterfront.js'
import { weatherNoise, createSky } from '../src/sky/sky.js'

test('window clipping retains visible glass at the desk, beside the frame and in the bedroom', () => {
  const point = new T.Vector3()
  const rect = new T.Vector4()
  for (const [w, h] of [[390,844], [1440,900], [2160,920]]) {
    const camera = new T.PerspectiveCamera(72, w / h, .018, 3000)
    let seen = 0
    for (const [x, z] of [[0,1.8], [-3.22,.22], [6.2,.7], [7.5,3.6], [0,6]]) {
      camera.position.set(x, 1.62, z)
      for (const yaw of [-1.52, -.76, 0, .68, 1.58, Math.PI]) {
        camera.rotation.set(-.16, yaw, 0, 'YXZ')
        camera.updateMatrixWorld()
        windowRect(camera,w,h,rect)
        if (yaw === Math.PI) assert.equal(rect.z * rect.w, 0)
        for (let x = -3.45; x < 9.35; x += .18) {
          for (const y of [.14, .81, 1.35, 1.98, 2.76]) {
            point.set(x,y,0).project(camera)
            if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) continue
            seen++
            const px = (point.x + 1)*w/2, py = (point.y + 1)*h/2
            assert.ok(px >= rect.x && px <= rect.x + rect.z && py >= rect.y && py <= rect.y + rect.w)
          }
        }
      }
    }
    assert.ok(seen > 500)
  }
})

test('outdoor rendering restores shadow bake, apartment background and scissor on failures', () => {
  const camera = new T.PerspectiveCamera(60, 1.5, .018, 3000)
  camera.position.set(0,1.62,3)
  camera.updateMatrixWorld()
  const outside = new T.Scene(), room = new T.Scene()
  const color = room.background = new T.Color(0x123456)
  let clipped, fail = outside
  const renderer = {
    shadowMap: { needsUpdate: true }, autoClear: true,
    getDrawingBufferSize: v => v.set(1440,900),
    setScissor() {}, setScissorTest: v => { clipped = v }, clearDepth() {},
    render(scene, view) {
      if (scene === outside) {
        assert.ok(clipped && !renderer.shadowMap.needsUpdate)
        assert.ok(view.near > 1 && view.far > 8000 && view.position.equals(camera.position))
      } else assert.ok(!clipped && renderer.shadowMap.needsUpdate && !renderer.autoClear)
      if (scene === fail) throw Error('interrupted')
    },
  }
  const pass = createWindowPass(renderer, room, outside)
  for (fail of [outside, room]) {
    assert.throws(() => pass(camera), /interrupted/)
    assert.ok(!clipped && renderer.shadowMap.needsUpdate && renderer.autoClear)
    assert.equal(room.background, color)
  }
})

test('weather changes relight reflected buildings while wave motion and wind use the same cache', () => {
  const sky = {
    phase: { value: new T.Vector3(1,0,0) }, resolution: { value: new T.Vector2() },
    fog: { value: 0 }, gloom: { value: 0 }, time: { value: 0 },
    windSpeed: { value: 0 }, noiseMap: { value: weatherNoise() },
  }
  const city = createWaterfront(sky,-120.4,true)
  const capture = riverCapture(city,sky,-120.4,true)
  const water = hudson(capture,sky,-120.4)
  assert.equal(water.material.uniforms.phase, createSky(sky).material.uniforms.phase)
  assert.equal(water.material.uniforms.reflected.value,capture.texture)
  assert.equal(water.material.uniforms.windSpeed,sky.windSpeed)
  const previous = {}
  let draws = 0, current = previous
  const renderer = {
    shadowMap: { needsUpdate: true },
    getRenderTarget: () => current, setRenderTarget: v => { current = v },
    getClearAlpha: () => 1, getClearColor() {}, setClearColor() {},
    getDrawingBufferSize: v => v.set(600,840),
    render(shore,camera) {
      assert.equal(shore,city)
      assert.equal(camera.position.y, 2*water.position.y-1.62)
      assert.equal(current.texture, capture.texture)
      draws++
    },
  }
  for (let i = 0; i < 300; i++) {
    sky.time.value = i / 30
    sky.windSpeed.value = i / 20
    capture.refresh(renderer)
  }
  assert.equal(draws,1)
  sky.phase.value.set(0,.8,.2)
  capture.refresh(renderer)
  sky.gloom.value = 1
  capture.refresh(renderer)
  sky.fog.value = 1
  capture.refresh(renderer)
  assert.equal(draws,4)
  assert.equal(current,previous)
  assert.deepEqual(sky.resolution.value.toArray(),[600,840])
  assert.ok(renderer.shadowMap.needsUpdate)
})
