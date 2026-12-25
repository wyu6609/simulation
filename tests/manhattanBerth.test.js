import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createWaterfront } from '../src/sky/waterfront.js'
import { manhattanBerth } from '../src/sky/ferrySchedule.js'

test('the Manhattan ferry berth connects to shore with clearance for the hull and open stern', () => {
  const { x, depth } = manhattanBerth
  for (const mobile of [false,true]) {
    const city = createWaterfront({},0,mobile)
    const quay = city.getObjectByName('Hudson piers and promenade')
    assert.equal(city.children.length,2)
    assert.ok(city.children.some(o=>o.isPoints))
    const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
    const below = (offset,d) => {
      ray.ray.origin.set(x+offset,6,-d)
      return ray.intersectObject(quay,false)[0]?.point.y
    }
    const lip = depth+4.75+.6, back = lip+54
    for (const offset of [-16,-13,-5,6,15,17]) {
      assert.equal(below(offset,depth+4.74),undefined)
    }
    const contact = new T.Raycaster(new T.Vector3(x+6,1,-depth),new T.Vector3(0,0,-1))
    assert.ok(Math.abs(contact.intersectObject(quay,false)[0].distance-4.75)<.001)
    assert.ok(Math.abs(below(14.7,lip+.1)-1.74)<.01)
    for (const d of [back-.1,back+.1,1160,1249.9,1250.1]) {
      const y = T.MathUtils.lerp(1.74,4.2,T.MathUtils.clamp((d-back)/(1250-back),0,1))
      assert.ok(Math.abs(below(13,d)-y)<.01)
    }
  }
})
