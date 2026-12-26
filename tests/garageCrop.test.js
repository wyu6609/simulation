import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { garageSight } from '../src/garage/visibility.js'
import { parkedRuns,runSize } from '../src/garage/parkedRuns.js'
import { panelPicker } from '../src/garage/level.js'

function fixture() {
  const car=new T.Group(), hinge=new T.Group()
  hinge.userData.panel='frontLeft'
  car.add(hinge)
  const g=new T.BufferGeometry()
  const xyz=[], ids=[]
  for (let i=0;i<9;i++) {
    const x=(i-4)*.42, j=xyz.length/3
    xyz.push(x-.04,1.48,0, x+.04,1.48,0, x,1.54,0)
    for (let n=0;n<runSize;n+=3) ids.push(j,j+1,j+2)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setIndex(ids)
  g.userData.pieces=[{end:ids.length,assembly:'dash'}]
  const mesh=new T.Mesh(g)
  hinge.add(mesh)
  const camera=new T.PerspectiveCamera(30,.45,.018,48)
  camera.position.set(0,1.5,2)
  return {g,car,camera,mesh}
}

test('all tiers clip the closed car to visible runs without changing picks or the next mirror',()=>{
  const {g,car,camera}=fixture()
  const sight=garageSight(car,[])
  const picker=panelPicker(car,{targets:{}},[],()=>{})
  picker.refresh()
  const indices=g.index.array.slice()
  const full=parkedRuns(g)
  g.setDrawRange(0,8*runSize)
  sight.update(camera,0)
  sight.apply({})
  assert.deepEqual(g.drawRange,{start:4*runSize,count:runSize})
  const ray=new T.Raycaster(new T.Vector3(1.68,1.5,2),new T.Vector3(0,0,-1))
  assert.equal(picker.hit(ray).label,'Open driver door')
  sight.restore()
  assert.deepEqual(g.drawRange,{start:0,count:8*runSize})
  camera.lookAt(.84,1.5,0)
  sight.update(camera,0)
  sight.apply({})
  assert.deepEqual(g.drawRange,{start:6*runSize,count:runSize})
  sight.restore()
  assert.equal(parkedRuns(g),full)
  assert.deepEqual(g.index.array,indices)
  for (const [tier,constrained] of [[1,false],[2,true],[2,false],[3,false]]) {
    sight.update(camera,tier,constrained)
    sight.apply({})
    assert.deepEqual(g.drawRange,{start:6*runSize,count:runSize})
    sight.restore()
    assert.deepEqual(g.drawRange,{start:0,count:8*runSize})
  }
  for (const [tier,panels] of [[0,{hood:.01}],[1,{rearLeft:1}],[2,{frontLeft:1}],[3,{hatch:.2}]]) {
    sight.update(camera,tier)
    sight.apply(panels)
    assert.deepEqual(g.drawRange,{start:0,count:8*runSize})
    sight.restore()
  }
})

test('shared wheels and transparent batches retain full index ranges in Safe Mode',()=>{
  for (const shared of [false,true]) {
    const {g,car,camera,mesh}=fixture()
    if (shared) car.add(mesh.clone())
    else mesh.material.transparent=true
    const sight=garageSight(car,[])
    sight.update(camera,0)
    sight.apply({})
    assert.deepEqual(g.drawRange,{start:0,count:Infinity})
    sight.restore()
  }
})

test('static car batches still get exact frustum cropping when a different panel opens',()=>{
  const {g,car,camera,mesh}=fixture()
  // Move the test strip from the hinge onto the rigid body.
  car.add(mesh)
  g.setDrawRange(0,8*runSize)
  const sight=garageSight(car,[])
  sight.update(camera,1)
  sight.apply({hood:.5})
  assert.deepEqual(g.drawRange,{start:4*runSize,count:runSize})
  sight.restore()
  assert.deepEqual(g.drawRange,{start:0,count:8*runSize})
})
