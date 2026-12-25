import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, BoxGeometry, MeshBasicMaterial, Mesh, Texture } from 'three'
import { watchContext } from '../src/contextRecovery.js'
import { createGarage } from '../src/garage.js'

function setup(lost = false) {
  const events = []
  const canvas = new EventTarget()
  const renderer = {
    domElement:canvas,
    getContext:() => ({ isContextLost:() => lost }),
    shadowMap:{ enabled:true, needsUpdate:false },
  }
  const loading = {
    step:label => events.push(label),
    finish:() => events.push('finish'),
  }
  const garage = { scene:new Scene(), releaseTargets:() => events.push('targets'), busy:false }
  const scene = new Scene(), outdoorScene = new Scene()
  const context = watchContext(renderer,{
    garage, loading, scene, outdoorScene,
    pause:() => events.push('pause'),
    resume:() => events.push('resume'),
  })
  const lose = () => canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))
  const restore = () => canvas.dispatchEvent(new Event('webglcontextrestored'))
  return { events, renderer, scene, outdoorScene, garage, context, lose, restore }
}

test('context recovery releases shared GPU state once per loss and keeps the scene graph intact',()=>{
  const { events, renderer, scene, outdoorScene, garage, context, lose, restore } = setup()
  const geometry = new BoxGeometry(), map = new Texture()
  const material = new MeshBasicMaterial({map})
  for (const root of [scene, outdoorScene, garage.scene]) root.add(new Mesh(geometry,material))
  const car = garage.scene.children[0]
  car.position.set(2,0,-3)
  const positions = geometry.attributes.position.array
  let releases = 0
  for (const resource of [geometry,map,material]) resource.addEventListener('dispose',()=>releases++)

  for (let i=1; i<=2; i++) {
    events.length = 0
    renderer.shadowMap.needsUpdate = false
    assert.equal(lose(),false)
    assert.equal(lose(),false)
    assert.equal(context.lost,true)
    assert.equal(releases,3*i)
    assert.deepEqual(events,['pause','Restoring graphics','targets'])
    restore()
    restore()
    assert.equal(context.lost,false)
    assert.equal(renderer.shadowMap.needsUpdate,true)
    assert.deepEqual(events.slice(3),['resume','finish'])
    assert.equal(garage.scene.children[0],car)
    assert.deepEqual(car.position.toArray(),[2,0,-3])
    assert.equal(geometry.attributes.position.array,positions)
  }
  context.dispose()
  assert.equal(lose(),true)
  assert.equal(context.lost,false)
})

test('loss at startup keeps the garage transition in charge of its loading indicator',()=>{
  const { events, renderer, garage, context, restore } = setup(true)
  assert.equal(context.lost,true)
  garage.busy = true
  renderer.shadowMap.enabled = false
  restore()
  assert.deepEqual(events,['pause','Restoring graphics','targets','resume'])
  assert.equal(renderer.shadowMap.needsUpdate,false)
  context.dispose()
})

test('terminal pagehide aborts a pending B1 visit before touching a disposed renderer',async()=>{
  for (const cancelDuringStage of [false,true]) {
    let released = 0
    const loading = {
      step() {},
      async stage() { garage.dispose() },
      error() { assert.fail('An aborted navigation should not report a loading failure') },
    }
    const garage = createGarage(null,null,loading,null,()=>released++)
    const visit = garage.enter()
    if (!cancelDuringStage) garage.dispose()
    await assert.rejects(visit,/B1 loading cancelled/)
    assert.equal(released,Number(cancelDuringStage))
    assert.equal(garage.active,false)
    assert.equal(garage.busy,false)
    assert.equal(garage.scene,undefined)
  }
})
