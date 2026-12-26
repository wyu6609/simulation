import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createFixtures } from '../src/fixtures.js'
import { createInterior } from '../src/interior.js'
import { lightApartment } from '../src/lighting.js'
import { hammocks } from '../src/hammocks.js'
import { islandSeat } from '../src/island.js'
import { disposeRooms } from '../src/disposeRooms.js'

function apartment() {
  const scene = new THREE.Scene(), fixtures = createFixtures()
  createInterior(scene, undefined, undefined, fixtures)
  const beds = new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial({vertexColors:true}))
  beds.name = 'Desk hammocks'
  scene.add(beds)
  for (const [i,name] of ['Ninja','Shadow'].entries()) {
    const cat = new THREE.Group()
    cat.name = name
    cat.position.copy(hammocks[i])
    scene.add(cat)
  }
  const update = lightApartment(scene,{shadowMap:{}},true,fixtures)
  function uniforms(name) {
    const material = scene.getObjectByName(name).material
    const program = { ...(material.isMeshStandardMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.lambert), uniforms:{} }
    material.onBeforeCompile(program)
    return program.uniforms
  }
  return { scene, fixtures, update, uniforms }
}

test('the four diffuse fields share one lightmap and independently respond to weather and switches', () => {
  const { fixtures, update, uniforms } = apartment()
  const { bounceMap, bounceSky, bouncePower } = uniforms('Walnut floor')
  for (const name of ['Apartment','Kitchen','Island','Granite counters','Subway tile']) {
    const u = uniforms(name)
    assert.equal(u.bounceMap.value,bounceMap.value)
    assert.equal(u.bouncePower.value,bouncePower.value)
  }
  const { data, width } = bounceMap.value.image
  assert.ok(data.byteLength<=160*1024)
  const sample = (x,z,c) => data[4*(Math.floor((x+4)*64/14)+width*Math.floor((z+.5)*64/14))+c]
  assert.ok(sample(0,.5,0)>sample(0,2.5,0) && sample(0,2.5,0)>0)
  assert.ok(sample(0,5.8,1)>sample(0,4.7,1) && sample(0,4.7,1)>0)
  assert.ok(sample(-3.1,4.91,2)>sample(-2,4.91,2) && sample(-2,4.91,2)>0)
  assert.ok(sample(3.45,5.6,3)>0)
  assert.equal(sample(4.2,4.1,3),0,'blocked by bedroom wall')
  const version = bounceMap.value.version
  const noon = {day:1,night:0,fog:0,rain:0,snow:0,clouds:0}
  update(noon)
  const sun = bounceSky.value.r
  assert.ok(bouncePower.value.x>0 && bouncePower.value.y>0)
  fixtures.toggle('kitchen')
  update({...noon,rain:1})
  assert.equal(bouncePower.value.x,0)
  assert.ok(bouncePower.value.y>0 && bounceSky.value.r<sun)
  fixtures.toggle('reading')
  update({...noon,night:1,day:0})
  assert.equal(bouncePower.value.y,0)
  assert.ok(bounceSky.value.r<sun*.1)
  assert.equal(bounceMap.value.version,version)
})

test('shader-only maps retire once across shared surfaces and remain releasable after context restoration', t => {
  const { scene, uniforms } = apartment()
  const { bounceMap, roomLight } = uniforms('Walnut floor')
  const { fibres } = uniforms('Kitchen')
  const releases = [bounceMap, roomLight, fibres].map(({value})=>t.mock.method(value,'dispose').mock)
  for (let pass = 1; pass <= 2; pass++) {
    disposeRooms(scene)
    for (const release of releases) assert.equal(release.callCount(),pass)
  }
})

test('stool contact stays local, cabinet reveals and refrigerator edges receive occlusion', () => {
  const { uniforms } = apartment()
  const { data, width, height } = uniforms('Kitchen').bounceMap.value.image
  function ao(x,y,c) {
    const u = Math.floor(width*(.5+x/7.2))
    const v = 56+Math.floor((height-56)*(c%3 ? y/2.9 : (y-3.8)/4))
    return data[4*(u+width*v)+c]
  }
  const {x,z} = islandSeat
  assert.ok(ao(x+.173,z+.165,0)>ao(x,z,0) && ao(x,z,0)>ao(0,z,0))
  assert.ok(ao(.559,2.33,1)>ao(.405,2.33,1))
  assert.ok(ao(.2505,.5,2)>ao(.12,.5,2))
  assert.ok(ao(-2.824,7.5,3)>ao(-2.824,6.45,3))
})

test('the bed contact fades independently when either cat is lifted', () => {
  const { scene, update, uniforms } = apartment()
  const { pressure } = uniforms('Desk hammocks')
  const noon = {day:1,night:0,fog:0,rain:0,snow:0,clouds:0}
  update(noon)
  assert.deepEqual(pressure.value.toArray(),[1,1])
  const cat = scene.getObjectByName('Shadow')
  cat.position.y += .09
  update(noon)
  assert.ok(pressure.value.y>0 && pressure.value.y<1)
  cat.position.y += .2
  update(noon)
  assert.deepEqual(pressure.value.toArray(),[1,0])
})
