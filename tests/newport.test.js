import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createNewport } from '../src/sky/newport.js'
import { waterfrontVisible } from '../src/visibility.js'
import { createSkyline } from '../src/skyline.js'

const river = -120.4

test('Newport podiums are separate, grounded, and use one material and one draw per lot', () => {
  const lots = []
  const district = createNewport({},river,lots)
  assert.equal(lots.length,7)
  assert.deepEqual(lots,district.children)
  assert.equal(new Set(lots.map(lot => lot.material)).size,1)
  for (const [i,lot] of lots.entries()) {
    assert.equal(lot.boundingBox.min.y,river+2)
    for (const other of lots.slice(0,i)) {
      assert.ok(!lot.boundingBox.intersectsBox(other.boundingBox),lot.name+' overlaps '+other.name)
    }
    const { attributes: { position, finish, normal, uv }, index } = lot.geometry
    assert.equal(normal.count,position.count)
    assert.equal(finish.count,position.count)
    assert.equal(uv.count,position.count)
    assert.ok(finish.array.includes(3),'storefront')
    assert.ok(finish.array.includes(4),'louvered machinery')
    assert.ok(finish.array.includes(5),'balustrades')
    const tri = new THREE.Triangle()
    for (let k=0; k<index.count; k+=3) {
      tri.setFromAttributeAndIndices(position,index.getX(k),index.getX(k+1),index.getX(k+2))
      assert.ok(tri.getArea() > .0001,lot.name)
    }
  }
  const drum = district.getObjectByName('Ellipse residences')
  assert.ok(drum.boundingBox.max.y > 28)
  assert.ok(drum.geometry.attributes.finish.array.includes(2))
})

test('all waterfront layers share the weather clock and leave the One WTC spire visible', () => {
  for (const mobile of [true,false]) {
    const scene = new THREE.Group()
    const renderer = {
      shadowMap: {}, getRenderTarget() {}, setRenderTarget() {}, render() {},
      getClearAlpha() {}, getClearColor() {}, setClearColor() {},
      getDrawingBufferSize: size => size.set(1200,800),
    }
    const update = createSkyline(scene,renderer,mobile)
    update(7,.02,{ day:.15,dusk:.85,night:0,wind:2,windSpeed:4,rain:.45,snow:0,fog:0,clouds:.6 })
    scene.updateMatrixWorld(true)
    const sky = scene.getObjectByName('Jersey City sky').material.uniforms
    assert.deepEqual(sky.phase.value.toArray(),[.15,.85,0])
    assert.equal(sky.rain.value,.45)
    for (const name of ['Ellipse residences', 'Esplanade traffic', 'Hudson River', 'Manhattan landmarks']) {
      const { uniforms } = scene.getObjectByName(name).material
      assert.equal(uniforms.phase,sky.phase)
      assert.equal(uniforms.time.value,7)
    }
    const sightline = new THREE.Raycaster()
    for (const eye of [new THREE.Vector3(1.66,1.62,1.12),new THREE.Vector3(-1.48,1.62,.74)]) {
      const target = new THREE.Vector3(-90,river+528,-1480)
      sightline.set(eye,target.sub(eye).normalize())
      assert.equal(sightline.intersectObjects(scene.userData.buildings).length,0)
    }
  }
})

test('wide shore bounds survive turns wherever a sample clears the sill and desk', () => {
  const camera = new THREE.PerspectiveCamera(70,1,.018,3000)
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4()
  const point = new THREE.Vector3(), crossing = new THREE.Vector3()
  const region = new THREE.Box3(new THREE.Vector3(-470,river,-132),new THREE.Vector3(470,river+12,-105))
  let culled = 0, seen = 0
  for (const aspect of [390/844,1440/900,844/390]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const [x,y,z] of [[0,1.22,1.26],[1.66,1.62,1.12],[-1.5,1.62,.38],[7,1.6,2.3]]) {
      const eye = camera.position.set(x,y,z)
      for (const yaw of [-1.1,-.3,0,.63,1.32]) {
        for (const pitch of [-.85,-.2,.32]) {
          camera.rotation.set(pitch,yaw,0,'YXZ')
          camera.updateMatrixWorld()
          frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
          const active = waterfrontVisible(eye,region,frustum)
          if (!active) culled++
          for (let x=-465; x<470; x+=17) {
            for (const d of [105,118,132]) {
              point.set(x,river+10,-d)
              if (!frustum.containsPoint(point)) continue
              crossing.lerpVectors(eye,point,eye.z/(eye.z+d))
              if (crossing.y < .13) continue
              crossing.lerpVectors(eye,point,(eye.y-.76)/(eye.y-point.y))
              if (Math.abs(crossing.x)<=1.04 && crossing.z>=.19 && crossing.z<=1.01) continue
              seen++
              assert.ok(active,'shore dropped during camera turn')
            }
          }
        }
      }
    }
  }
  assert.ok(culled>0 && seen>0)
})
