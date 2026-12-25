import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createEsplanade } from '../src/sky/esplanade.js'

const river = -120.4
test('a hinged walk connects the open quay to the covered landing and aft ferry deck', () => {
  const sky = { time:{value:0}, phase:{value:new T.Vector3(1,0,0)} }
  for (const mobile of [true,false]) {
    const sections = []
    const promenade = createEsplanade(sky,river,sections,mobile)
    promenade.updateMatrixWorld(true)
    const dock = promenade.getObjectByName('Hudson ferry landing')
    assert.ok(sections.includes(dock))
    const deck = dock.getObjectByName('Gangways, pontoon and boarding canopy')
    const edge = promenade.getObjectByName('Hudson River promenade paving and furniture')
    assert.equal(deck.material.uniforms.time,sky.time)
    const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
    function at(x,d,y=1.7) {
      ray.ray.origin.set(x,river+2+y,-d)
      return ray.intersectObjects([edge,deck],false)[0]?.point.y-river-2
    }
    for (const x of [38.4,43.6]) {
      assert.ok(Math.abs(at(x,131.99))<.001)
      for (const d of [132.5,136,144,149.5,150.1,154]) {
        assert.ok(Math.abs(at(x,d)+.62*Math.min(1,(d-132)/18))<.001)
      }
      assert.ok(at(x,154,8)>3.35)
    }
    assert.ok(Math.abs(at(53.3,161.96)+.235)<.003)
    assert.ok(Number.isNaN(at(42,175)))
    const units = dock.getObjectByName('Rubber fenders and mooring bollards')
    assert.ok(units.isInstancedMesh && units.count>=10)
    const people = dock.getObjectByName('Hudson ferry passengers')
    assert.ok(people.geometry.isInstancedBufferGeometry && people.geometry.instanceCount>=36)
    const {path,trip} = people.geometry.attributes
    for (let i=0;i<trip.count;i++) {
      assert.ok(trip.getZ(i)<0)
      if (trip.getY(i)===0) continue
      for (const t of [0,.5,1]) {
        const x = path.getX(i)+t*path.getZ(i), d = -path.getY(i)-t*path.getW(i)
        assert.ok(Math.abs(at(x,d)+.62*T.MathUtils.clamp((d-132)/18,0,1))<.01)
      }
    }
    let tris = 0, draws = 0
    dock.traverse(o => {
      if (!o.geometry) return
      draws++
      tris += o.geometry.index.count*(o.geometry.instanceCount||o.count)/3
    })
    assert.ok(draws<=4 && tris<(mobile ? 1850 : 2000))
  }
})
