import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createPrecipitation } from '../src/precipitation.js'
import { createCats } from '../src/cats.js'
import { createFloor } from '../src/floor.js'
import { fleeceMaterial } from '../src/player/driverFleece.js'
import { prepareTransforms } from '../src/sceneTransforms.js'
import { timer, resources } from '../src/performance.js'
import { registerVariants } from '../src/disposeRooms.js'

test('pure rain and snow submit only their own particles and retain crossfade seeds', () => {
  for (const compact of [true, false]) {
    const scene = new T.Scene()
    const update = createPrecipitation(scene, compact)
    const field = scene.getObjectByName('Precipitation')
    const attribute = field.geometry.attributes.particle
    const count = compact ? 880 : 1600
    const set = (rain, snow) => update(1, { rain, snow, day: 1, dusk: 0, night: 0, wind: 2 })
    set(1, 1)
    assert.equal(field.geometry.instanceCount, count * 2)
    const pairs = attribute.array.slice()
    for (const type of [0, 1]) {
      set(1 - type, type)
      assert.equal(field.geometry.instanceCount, count)
      for (let j = 0; j < count * 4; j++) {
        assert.equal(attribute.array[j], pairs[8 * Math.floor(j / 4) + type * 4 + j % 4])
      }
      const version = attribute.version
      set((1 - type) / 4, type / 4)
      assert.equal(attribute.version, version)
      assert.equal(field.geometry.instanceCount, Math.ceil(count * .5 / .86))
      set(.4, .6)
      assert.deepEqual(attribute.array, pairs)
    }
    set(0, 0)
    assert.equal(field.visible, false)
  }
})

test('Safe Mode precipitation sheds load and recovers without replacing the field', () => {
  const scene = new T.Scene()
  scene.userData.tier = 0
  const update = createPrecipitation(scene, true)
  const field = scene.getObjectByName('Precipitation')
  const geometry = field.geometry
  for (const [on,count] of [[false,220],[true,141],[false,220]]) {
    scene.userData.constrained = on
    update(1,{ rain:1, snow:0, day:1, dusk:0, night:0, wind:2 })
    assert.equal(field.geometry, geometry)
    assert.equal(geometry.instanceCount,count)
  }
})

test('reflection and main passes each see current poses without repeating transforms', () => {
  const scene = new T.Scene()
  const begin = prepareTransforms(scene)
  const cat = new T.Group(), room = new T.Group()
  const toe = new T.Bone()
  cat.add(toe)
  scene.add(cat, room)
  cat.position.x = 3
  toe.position.x = .1
  let updates = 0
  const update = room.updateMatrixWorld
  room.updateMatrixWorld = () => { updates++; update.call(room) }
  begin()
  cat.visible = false
  scene.onBeforeRender()
  assert.equal(toe.matrixWorld.elements[12], 0)
  cat.visible = true
  scene.onBeforeRender()
  assert.equal(updates, 1)
  assert.equal(toe.matrixWorld.elements[12], 3.1)
  begin()
  toe.position.x = .2
  scene.onBeforeRender()
  assert.equal(updates, 2)
  assert.equal(toe.matrixWorld.elements[12], 3.2)
})

test('a sampled pose skips only consecutive visible frames and resumes after culling', () => {
  const scene = new T.Scene()
  const begin = prepareTransforms(scene), rig = new T.Group()
  scene.add(rig)
  let updates = 0
  rig.updateMatrixWorld = () => { updates++; rig.matrixWorldNeedsUpdate = false }
  function step() { begin(); scene.onBeforeRender(); scene.onBeforeRender() }
  rig.userData.reusePose = true
  step()
  step()
  step()
  assert.equal(updates,1)
  rig.visible = false
  step()
  rig.visible = true
  step()
  assert.equal(updates,2)
  rig.matrixWorldNeedsUpdate = true
  step()
  rig.userData.reusePose = false
  step()
  assert.equal(updates,4)
})

test('all cats reuse identical skin bindings while retaining independent coats and skeletons', () => {
  const { cats } = createCats(new T.Scene(), () => .35)
  const rigs = cats.map(c => c.root.getObjectByProperty('isSkinnedMesh', true))
  const count = attr => new Set(rigs.map(r => r.geometry.attributes[attr])).size
  assert.equal(count('skinIndex'), 1)
  assert.equal(count('skinWeight'), 1)
  assert.equal(count('color'), 4)
  assert.equal(new Set(rigs.map(r => r.skeleton)).size, 4)
})

test('monochrome maps preserve original resolution, linear filtering and grayscale multiplication', () => {
  const room = new T.Scene()
  createFloor(room, () => .5)
  for (const [material, height] of [[room.getObjectByName('Walnut floor').material, 512], [fleeceMaterial(), 256]]) {
    const { map } = material
    assert.equal(map.format, T.RedFormat)
    assert.equal(map.image.data.byteLength, 256 * height)
    assert.ok(map.generateMipmaps)
    const shader = { fragmentShader: '#include <map_fragment>' }
    material.onBeforeCompile(shader)
    assert.match(shader.fragmentShader, /texture2D\(map, vMapUv\).rrr/)
  }
})

test('diagnostics count shared buffers once, including hidden objects', () => {
  const scene = new T.Scene()
  const g = new T.PlaneGeometry()
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ map: new T.DataTexture(new Uint8Array(8), 4, 2, T.RedFormat) }))
  const clone = mesh.clone()
  clone.visible = false
  scene.add(mesh, clone)
  const geometry = [g.index, ...Object.values(g.attributes)].reduce((s, a) => s + a.array.byteLength, 0)
  assert.deepEqual(resources([scene]), { geometry, textures: 8, visible: 1, hidden: 1 })
})

test('diagnostics include inactive index variants once and remove released variants', () => {
  const scene = new T.Scene()
  const full = new T.PlaneGeometry()
  const reduced = new T.BufferGeometry()
  for (const [name, a] of Object.entries(full.attributes)) reduced.setAttribute(name, a)
  reduced.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2]), 1))
  const a = new T.Mesh(full), b = new T.Mesh(reduced)
  scene.add(a,b)
  registerVariants(a,full,reduced)
  registerVariants(b,full,reduced)
  const bytes = [full.index,reduced.index,...Object.values(full.attributes)].reduce((n,x)=>n+x.array.byteLength,0)
  assert.equal(resources([scene]).geometry,bytes)
  b.geometry=full
  assert.equal(resources([scene]).geometry,bytes)
  registerVariants(a)
  registerVariants(b)
  assert.equal(resources([scene]).geometry,bytes-reduced.index.array.byteLength)
})

test('GPU sampling falls back without timing support and never waits on a pending query', () => {
  const unsupported = timer({ getExtension: () => null })
  unsupported.start()
  assert.equal(unsupported.stop(), undefined)
  let ready = false, disjoint = false, queries = 0, ends = 0
  const gpu = timer({
    getExtension: () => ({}), isContextLost: () => false,
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
    createQuery: () => ++queries, beginQuery() {}, endQuery() { ends++ }, deleteQuery() {},
    getParameter: () => disjoint,
    getQueryParameter: (q, what) => {
      if (what === 1) return ready
      assert.ok(ready && !disjoint)
      return 1800000
    },
  })
  gpu.start(); gpu.stop()
  gpu.start(); gpu.stop()
  assert.equal(queries, 1)
  assert.equal(ends, 1)
  ready = true
  gpu.start()
  assert.equal(gpu.stop(), 1.8)
  disjoint = true
  gpu.start()
  assert.equal(gpu.stop(), undefined)
})

test('GPU timing reuses a query and never counts a stale result as a fresh sample',()=>{
  let available = false, created = 0, deleted = 0, reads = 0, active = false
  const gpu = timer({
    getExtension:()=>({TIME_ELAPSED_EXT:4}),isContextLost:()=>false,
    QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,
    getParameter:()=>false,
    getQueryParameter(q,key) {
      if(key===1) return available
      reads++
      return 17e6
    },
    createQuery:()=>++created,
    deleteQuery(){deleted++},
    beginQuery(){assert.ok(!active);active=true},
    endQuery(){assert.ok(active);active=false},
  })
  assert.equal(gpu.start(),undefined)
  gpu.stop()
  assert.equal(gpu.start(),undefined)
  assert.equal(reads,0)
  available = true
  assert.equal(gpu.start(),17)
  gpu.stop()
  available = false
  assert.equal(gpu.start(),undefined)
  assert.equal(gpu.stop(),17)
  gpu.dispose()
  assert.equal(created,1)
  assert.equal(deleted,1)
})
