import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createMirrors} from '../src/garage/pearl.js'

test('mobile garage spreads mirror refreshes across frames and restores state after failure',()=>{
  const body=new T.Group(),scene=new T.Scene()
  scene.add(body)
  for(let i=0;i<3;i++) {
    const material=new T.ShaderMaterial({uniforms:{
      center:{value:new T.Vector3()},aim:{value:new T.Vector3(0,0,1)},
      reflection:{value:null},wing:{value:i!==0},crop:{value:new T.Vector4()}
    }})
    material.name='rear-facing-mirror'
    const mesh=new T.Mesh(new T.PlaneGeometry(),material)
    mesh.position.x=i*.2
    body.add(mesh)
  }
  scene.updateMatrixWorld(true)
  const prior={},eye={position:new T.Vector3(0,1,3)}
  let target=prior,captures=0,fail=true,applied=0,restored=0,active=false
  const detail={apply(){assert.ok(!active);active=true;applied++},restore(){assert.ok(active);active=false;restored++}}
  const renderer={
    getRenderTarget:()=>target,setRenderTarget:t=>{target=t},
    render(){assert.ok(active);assert.ok(body.children.every(x=>!x.visible));if(fail) throw Error('capture interrupted');captures++}
  }
  const mirrors=createMirrors(body,scene,renderer)
  const wall=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial())
  wall.position.x=2
  wall.rotation.y=-Math.PI/2
  const distant=wall.clone()
  distant.position.x=30
  scene.add(wall,distant)
  scene.updateMatrixWorld()
  let released=0
  renderer.compile=(selected,camera,lights)=>{
    assert.equal(lights,scene)
    assert.equal(target.width,1)
    target.addEventListener('dispose',()=>released++)
    assert.deepEqual(selected.children,[wall])
    assert.equal(wall.parent,scene)
    if(fail) throw Error('compile interrupted')
  }
  assert.throws(()=>mirrors.prime(),/compile interrupted/)
  assert.equal(target,prior)
  fail=false
  mirrors.prime()
  assert.equal(target,prior)
  assert.equal(captures,0)
  assert.equal(released,2)
  fail=true
  const update=()=>mirrors.update(eye,{},false,false,false,false,false,false,1,detail)
  assert.throws(update,/capture interrupted/)
  assert.equal(target,prior)
  assert.equal(applied,restored)
  assert.ok(!active)
  assert.ok(body.children.every(x=>x.visible))
  fail=false
  for(let i=1;i<=3;i++) {
    update()
    assert.equal(captures,i)
    assert.equal(target,prior)
    assert.ok(body.children.every(x=>x.visible))
  }
  update()
  assert.equal(captures,3)
  assert.equal(applied,4)
  assert.equal(applied,restored)
  assert.ok(!active)
  mirrors.dispose()
})
