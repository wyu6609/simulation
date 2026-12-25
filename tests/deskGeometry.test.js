import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createDesk } from '../src/desk.js'
import { reduceMotion } from '../src/settings.js'

function buildDesk() {
  // Stub just the canvas operations for labels. Keep the scene and meshes real.
  const ctx = new Proxy({}, {
    get: (target, key) => target[key] ?? (() => ({ addColorStop() {}, width: 20 })),
  })
  const { document, Path2D } = globalThis
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  globalThis.Path2D = class {}
  try {
    const scene = new THREE.Scene()
    const desk = createDesk(scene, { main: new THREE.Texture(), portrait: new THREE.MeshBasicMaterial() })
    scene.updateMatrixWorld(true)
    return { scene, desk }
  } finally {
    if (document === undefined) delete globalThis.document
    else globalThis.document = document
    if (Path2D === undefined) delete globalThis.Path2D
    else globalThis.Path2D = Path2D
  }
}

test('desk batches share vertices and preserve finish tags and overbright colors', () => {
  const { scene, desk } = buildDesk()
  let bytes = 0
  scene.traverse(obj => {
    if (obj.isGroup) assert.ok(obj.children.length, 'empty construction group')
    if (!obj.isMesh) return
    const { attributes, index } = obj.geometry
    if (index) {
      assert.ok(index.array.every(i => i < attributes.position.count), obj.name)
      bytes += index.array.byteLength
    }
    for (const attr of Object.values(attributes)) bytes += attr.array.byteLength
  })
  assert.ok(bytes < 2 * 1024 * 1024, `Desk geometry uses ${bytes} bytes`)
  const attrs = name => scene.getObjectByName(name).geometry.attributes
  for (const mesh of [...desk.solids, desk.base, desk.cushion]) {
    const { position, normal, finishCode } = mesh.geometry.attributes
    assert.equal(normal.normalized, true, mesh.name)
    if (finishCode) assert.equal(finishCode.count, position.count, mesh.name)
  }
  assert.ok(attrs('Desk').finishCode.array.includes(1))
  assert.ok(attrs('Desk').finishCode.array.includes(5))
  assert.ok(attrs('Desk chair').finishCode.array.includes(4))
  assert.equal(attrs('Gaming PC').finishCode, undefined)
  assert.equal(attrs('Desk LEDs').normal, undefined)
  for (const name of ['Desk LEDs', 'Desk hammocks']) {
    const { color } = attrs(name)
    assert.ok(!color.normalized && color.array.some(v => v > 1), name)
  }
})

test('the display and PC stay pickable and the fans and chair move independently', () => {
  const { scene, desk } = buildDesk()
  const ray = new THREE.Raycaster(new THREE.Vector3(0.015, 1.114, 1.26), new THREE.Vector3(0, 0, -1))
  assert.ok(ray.intersectObject(desk.screen).length)
  const origin = desk.glass.localToWorld(new THREE.Vector3(0, 0.24, 0.25))
  ray.set(origin, new THREE.Vector3(0, 0, -1).transformDirection(desk.glass.matrixWorld))
  assert.ok(ray.intersectObject(desk.glass).length)
  const fans = scene.getObjectByName('PC fans')
  assert.equal(fans.parent, desk.glass.parent)
  desk.update(0.6)
  assert.equal(fans.material.uniforms.angle.value > 0, !reduceMotion)
  desk.cushion.rotation.y = 0.5
  scene.updateMatrixWorld(true)
  assert.notDeepEqual(desk.cushion.matrixWorld, desk.base.matrixWorld)
})

test('keyboard legends keep full resolution in one channel and use it for alpha', () => {
  const { scene } = buildDesk()
  const masks = []
  scene.traverse(o => {
    if (o.material?.alphaMap) masks.push(o.material)
  })
  assert.equal(masks.length, 1)
  const [material] = masks
  const mask = material.alphaMap
  assert.equal(mask.format, THREE.RedFormat)
  assert.equal(mask.colorSpace, THREE.NoColorSpace)
  assert.ok(mask.generateMipmaps)
  assert.deepEqual([mask.image.width, mask.image.height], [1600, 560])
  const shader = { fragmentShader: THREE.ShaderLib.basic.fragmentShader }
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /texture2D\(alphaMap, vAlphaMapUv\)\.r/)
})

test('speaker leads clear the desktop and reach separate rear ports above the graphics cable', () => {
  const { scene } = buildDesk()
  const desk = scene.getObjectByName('Desk')
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,0,1))
  function crosses(x,y,z,spread=.008) {
    ray.ray.origin.set(x,y,z).addScaledVector(ray.ray.direction,-spread)
    assert.ok(ray.intersectObject(desk,false).some(hit => hit.distance <= 2*spread), [x,y,z])
  }
  // Both satellite bends, the taut horizontal run and the paired drop.
  for (const x of [-.948,.542]) crosses(x,.724,.155)
  for (const x of [-.8,-.39,0,.22,.43]) crosses(x,.598,.192)
  for (const x of [.616,.628]) crosses(x,.51,.155)
  ray.ray.direction.set(0,-1,0)
  crosses(.676,.278,.425)
  crosses(.698,.332,.425)
})

test('the supply sits under the card, with the IEC lead plugged into its rear panel', () => {
  const { scene, desk } = buildDesk()
  const pc = scene.getObjectByName('Gaming PC')
  const side = desk.glass.parent
  const ray = new THREE.Raycaster(side.localToWorld(new THREE.Vector3(-.15,.098,.14)),
    new THREE.Vector3(0,0,-1).transformDirection(side.matrixWorld))
  const face = ray.intersectObject(pc,false)[0]
  assert.ok(face && face.distance < .025)
  ray.ray.origin.set(.615,.098,.418)
  ray.ray.direction.set(0,0,1)
  const connector = ray.intersectObject(pc,false)[0]
  assert.ok(connector && Math.abs(connector.point.z-.45) < .001)
  ray.ray.origin.set(.615,.13,.43)
  ray.ray.direction.set(0,-1,0)
  const cable = ray.intersectObject(scene.getObjectByName('Desk'),false)[0]
  assert.ok(cable && cable.distance < .04)
})

test('Safe Mode reduces only the fixed desktop maps and preserves shared shadow and interaction targets', () => {
  const { scene, desk } = buildDesk()
  const maps = [], shadows = new Set()
  scene.traverse(({material,name}) => {
    if (name==='Desk shadows') shadows.add(material)
    for (const map of [material?.map,material?.alphaMap]) {
      if (map?.image?.width===1600 || map?.image?.height===432) maps.push(map)
    }
  })
  assert.equal(shadows.size,1)
  const originals = maps.map(map => map.image)
  const monitor = desk.screen.material.map
  desk.update(.6,true)
  assert.deepEqual(maps.map(map=>map.image.width).sort(),[512,800])
  assert.equal(desk.screen.material.map,monitor)
  desk.update(.7,false)
  maps.forEach((map,i)=>assert.equal(map.image,originals[i]))
  desk.releaseCanvases()
})
