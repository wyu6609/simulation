import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { behindZ, behindColumn, pearlOcclusion } from '../src/garage/occlusion.js'
import { garageSight } from '../src/garage/visibility.js'

const v=(x,y,z)=>new Vector3(x,y,z)
test('the full projected box must fit behind an opaque rectangle from either side',()=>{
  const box=new Box3(v(-.4,0,-.5),v(.4,2,.5))
  const covered=(z,depth,edge)=>behindZ(v(0,1,z),box,depth,-edge,edge,0,2)
  assert.ok(covered(3,1,.33))
  assert.ok(covered(-3,-1,.33))
  assert.ok(!covered(3,1,.31)) // near corner is visible
  assert.ok(!covered(3,0,2)) // straddles the blocker
  assert.ok(!covered(3,-1,2))
  assert.ok(!covered(1,1,2))
  assert.ok(!behindZ(v(0,1,3),box,1,-2,2,0,1.7))
})

test('pillars hide full parked vehicles, restore mirror visibility and keep edge slivers',()=>{
  const eye=new PerspectiveCamera(72,1,.018,48), pearl=new Group(), other=new Mesh(new BoxGeometry(1.9,1.6,4.5))
  other.position.set(3.8,.8,-4.65)
  pearl.position.z=-2.35
  eye.position.set(2.25,1.62,.78)
  eye.lookAt(other.position)
  const sight=garageSight(pearl,[other])
  sight.update(eye)
  sight.apply({})
  assert.ok(!other.visible)
  sight.restore()
  assert.ok(other.visible)
  eye.position.x+=.51
  assert.ok(!behindColumn(eye.position,new Box3().setFromObject(other)))
  eye.lookAt(other.position)
  sight.update(eye)
  sight.apply({})
  assert.ok(other.visible)
})

test('Pearl occludes behind its firewall only for closed poses and only during the eye pass',()=>{
  const car=new Group()
  const hidden=new Mesh(new BoxGeometry(.15,.12,.05))
  hidden.position.set(0,.6,.4)
  const high=hidden.clone(), lod=hidden.clone()
  lod.visible=false
  high.position.y=1.2
  car.add(hidden,high,lod)
  const parts=pearlOcclusion(car)
  const eye=v(0,1.62,5)
  parts.apply(eye,{})
  assert.ok(!hidden.visible && high.visible)
  parts.restore()
  assert.ok(hidden.visible && !lod.visible)
  for(const part of ['frontLeft','frontRight','rearLeft','rearRight','hood','hatch']) {
    parts.apply(eye,{[part]:.001})
    assert.ok(hidden.visible)
    parts.restore()
  }
  parts.apply(eye,{})
  assert.ok(!hidden.visible)
  parts.restore()
  parts.apply(v(0,1.62,-3.5),{})
  assert.ok(hidden.visible)
})
