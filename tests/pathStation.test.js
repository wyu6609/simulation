import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createEsplanade } from '../src/sky/esplanade.js'
import { stationRoles } from '../src/sky/promenadeCrowd.js'

const river = -120.4, base = river+2
const sky = { time:{ value:0 }, rain:{ value:0 } }
const shore = createEsplanade(sky,river,[])
shore.updateMatrixWorld(true)
const station = shore.getObjectByName('Exchange Place PATH')
const people = station.getObjectByName('PATH passengers')
const stairs = people.material.uniforms.stairs.value
const paving = []
shore.traverse(m => {
  if (m.name.endsWith('paving and furniture') || m.name === 'Promenade lamps, benches and bollards') paving.push(m)
})
const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
function height(x,d) {
  ray.ray.origin.set(x,base+1.35,-d)
  return ray.intersectObjects(paving,false)[0]?.point.y-base
}

test('both PATH stair wells cut through the paving, with dry landings beneath glass roofs', () => {
  const [start,run,rise,count] = stairs
  assert.ok(rise*count>1.5 && rise*count<2)
  for (const x of [-53,53]) {
    for (const lane of [-4,-1.5,1.5,4]) {
      assert.ok(Math.abs(height(x+lane,start-.2))<.001)
      for (let j=0;j<count;j++) {
        const y = height(x+lane,start+run*(j+.5))
        assert.ok(Math.abs(y+rise*(j+1))<.001, 'pavement bridged tread '+j)
      }
      assert.ok(Math.abs(height(x+lane,109.4)+rise*count)<.001)
    }
  }
  assert.ok(station.getObjectByName('PATH and Hudson-Bergen Light Rail signs and glazing').material.transparent)
  assert.ok(people.geometry.isInstancedBufferGeometry)
  assert.equal(people.material.uniforms.time,sky.time)
  assert.equal(people.material.uniforms.rain,sky.rain)
})

test('passenger routes, seats and contact shadows stay on their surfaces at every crowd preset', () => {
  const { path,style,trip } = people.geometry.attributes
  const { WALK,COMMUTE,SIT,WAIT } = stationRoles
  const [start,run,rise,count] = stairs
  for (let i=0;i<path.count;i++) {
    const moving = style.getX(i) < SIT
    for (let j=0;j<=(moving ? 21 : 0);j++) {
      const progress = j/21
      const x = path.getX(i) + progress*path.getZ(i)
      const d = -path.getY(i) - progress*path.getW(i)
      const elevation = trip.getZ(i) ? -rise * THREE.MathUtils.clamp(Math.ceil((d-start)/run),0,count) : 0
      const expected = style.getX(i)===SIT ? .49 : elevation
      assert.ok(Math.abs(height(x,d)-expected)<.04, 'passenger blocked at '+[x,d])
    }
  }
  for (const density of [.6,.82,1]) {
    for (const side of [-1,1]) {
      const roles = new Set()
      let families = 0
      for (let i=0;i<Math.floor(path.count*density);i++) {
        if (side*path.getX(i)<0) continue
        roles.add(style.getX(i))
        if (style.getY(i)>.8) continue
        assert.equal(path.getX(i),path.getX(i-1))
        assert.equal(trip.getX(i),trip.getX(i-1))
        assert.equal(trip.getY(i),trip.getY(i-1))
        families++
      }
      assert.ok(families>0)
      assert.deepEqual(roles,new Set([WALK,COMMUTE,SIT,WAIT]))
    }
  }
})
