import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildNeighbors } from '../src/garage/neighbors.js'
import { buildGarage } from '../src/garage/architecture.js'
import { bays } from '../src/garage/architecturalSurfaces.js'

test('neighbors sit on four tires inside their stall hitboxes, clear of the aisle and wheel stops', () => {
  const scene=new THREE.Scene()
  const {obstacles}=buildNeighbors(scene)
  const room=buildGarage(new THREE.Scene())
  assert.deepEqual(obstacles.map(o=>o.x),bays.filter(x=>x!==0))
  for (const [i,{x,z,w,d}] of obstacles.entries()) {
    const car=scene.children[i], bounds=new THREE.Box3().setFromObject(car)
    assert.equal(z,-2.35)
    assert.ok(bounds.min.x>=x-w/2 && bounds.max.x<=x+w/2)
    assert.ok(bounds.min.z>=z-d/2 && bounds.max.z<=z+d/2)
    assert.ok(bounds.max.y>1.4 && bounds.max.y<1.84)
    assert.equal(bounds.min.y,0)
    for (const wall of room.obstacles) {
      assert.ok(Math.abs(wall.x-x)>(wall.w+w)/2 || Math.abs(wall.z-z)>(wall.d+d)/2)
    }
    const {position}=car.geometry.attributes
    const tires=new Set()
    for (let k=0;k<position.count;k++) {
      if (position.getY(k)>.001) continue
      tires.add(Math.sign(position.getX(k))+2*Math.sign(position.getZ(k)))
    }
    assert.deepEqual(tires,new Set([-3,-1,1,3]))
  }
})

test('each parked car shares the lacquer and glazing passes without individual wheel draws', () => {
  const scene=new THREE.Scene()
  buildNeighbors(scene)
  const materials=new Set()
  let bytes=0, triangles=0, batches=0
  for (const car of scene.children) {
    assert.equal(car.children.length,1)
    assert.ok(car.children[0].material.transparent)
    car.traverse(mesh=>{
      const {attributes,index}=mesh.geometry
      batches++
      materials.add(mesh.material)
      bytes+=index.array.byteLength
      triangles+=index.count/3
      for (const a of Object.values(attributes)) {
        assert.equal(a.count,attributes.position.count)
        assert.ok(a.array.every(Number.isFinite))
        bytes+=a.array.byteLength
      }
    })
  }
  assert.equal(materials.size,2)
  assert.equal(batches,8)
  assert.ok(triangles<32000 && bytes<1024*1024)
})

test('the main eye culls entire parked cars and restores them for mirrors and interaction',async()=>{
  const {garageSight}=await import('../src/garage/visibility.js')
  const scene=new THREE.Scene(), vehicle=new THREE.Group()
  vehicle.position.z=-2.35
  const {parked}=buildNeighbors(scene)
  const eye=new THREE.PerspectiveCamera(58,.46,.018,48)
  const sight=garageSight(vehicle,parked)
  eye.position.set(0,1.62,3)
  eye.lookAt(0,.94,-2.35)
  sight.update(eye)
  sight.apply()
  assert.equal(vehicle.visible,true)
  assert.ok(parked.every(car=>!car.visible))
  eye.lookAt(0,1.6,6)
  sight.update(eye)
  sight.apply()
  assert.ok(!vehicle.visible && !sight.exhaust)
  sight.restore()
  assert.ok(vehicle.visible && parked.every(car=>car.visible))
})
