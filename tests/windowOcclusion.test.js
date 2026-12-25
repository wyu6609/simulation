import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createVisibility } from '../src/visibility.js'
import { createBedroomPocket, bedroomDoorX } from '../src/pocket.js'

function fixture() {
  const room = new T.Scene(), outside = new T.Group()
  const shell = new T.Group(), weather = new T.Group()
  shell.name = 'Apartment'
  weather.name = 'Window weather'
  room.add(shell,weather)
  const door = createBedroomPocket()
  const { apply } = createVisibility(room,{ solids:[] },outside,undefined,[],door)
  const camera = new T.PerspectiveCamera(64,390/844,.018,48)
  function look(x,z,yaw,pitch=0) {
    camera.position.set(x,1.62,z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    apply(camera)
    assert.equal(weather.visible,outside.visible)
    return outside.visible
  }
  return { camera, look, door }
}

test('opaque room partitions hide the whole window pass, restoring it at open bedroom sight lines',()=>{
  const { look, door } = fixture()
  assert.ok(!look(2.9,1.3,-1.1))
  assert.ok(!look(4.02,1.3,1.1))
  assert.ok(look(2.9,1.3,0))
  assert.ok(look(4.02,1.3,0))
  assert.ok(look(2.5,4,-.76))
  door.toggle()
  door.update(1)
  assert.ok(!look(2.5,4,-.76))
  door.toggle()
  door.update(1)
  assert.ok(look(2.5,4,-.76))
})

test('all sampled clear rays to either window survive clipping, including tilted and wide views',()=>{
  const { camera, look } = fixture()
  const point = new T.Vector3()
  let seenAcrossDoor = 0
  for (const aspect of [390/844,1440/900,844/390]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const [x,z] of [[.5,1.2],[2.8,2.3],[3,4],[.3,6],[4,1.2],[4,2.8],[6,3.9],[8.4,1.2]]) {
      for (const pitch of [-.65,0,.51]) {
        for (let i=-22;i<=22;i++) {
          const visible = look(x,z,i*.1,pitch)
          for (let u=-3.35;u<9.35;u+=.2) {
            const crossing = (x-bedroomDoorX)*(u-bedroomDoorX)<0
            const distance = crossing ? (bedroomDoorX-x)/(u-x) : 0
            const at = z*(1-distance)
            if (crossing && (at<2.25 || at>3.55)) continue
            for (const y of [.16,1.62,2.68]) {
              if (crossing && 1.62+distance*(y-1.62)>2.19) continue
              point.set(u,y,0).project(camera)
              if (Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))<=1) {
                if (crossing) seenAcrossDoor++
                assert.ok(visible)
              }
            }
          }
        }
      }
    }
  }
  assert.ok(seenAcrossDoor>1000)
})
