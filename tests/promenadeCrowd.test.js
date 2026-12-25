import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createPromenadeCrowd } from '../src/sky/promenadeCrowd.js'
import { createEsplanade } from '../src/sky/esplanade.js'

const river = -120.4
const sky = { time:{value:0}, phase:{value:[1,0,0]}, rain:{value:0} }
const blocks = []
const crowd = createPromenadeCrowd(sky,river,blocks)
const lanes = blocks[0].material.uniforms.lanes.value.image

test('families, strollers, runners and commuters share instanced weather and bounded geometry', () => {
  assert.deepEqual(blocks,crowd.children)
  assert.ok(blocks.length <= 5)
  let triangles = 0, families = 0
  const roles = new Array(7).fill(0)
  for (const mesh of blocks) {
    const {geometry:g,material:m} = mesh
    assert.ok(g.isInstancedBufferGeometry && m.depthTest && !m.depthWrite)
    assert.equal(m.uniforms.time,sky.time)
    assert.equal(m.uniforms.rain,sky.rain)
    assert.equal(mesh.position.y,river+2)
    assert.equal(mesh.boundingBox.min.y,river+2)
    assert.ok(mesh.boundingBox.max.y >= river+4)
    const {path,style} = g.attributes
    triangles += g.instanceCount*g.index.count/3
    assert.equal(path.count,g.instanceCount)
    for (let i=0;i<path.count;i++) {
      const role = style.getX(i)
      roles[role]++
      if (role>=4) continue
      assert.ok(path.getW(i)>0 && path.getX(i)<1)
      if (!i || path.getY(i)!==path.getY(i-1)) continue
      // Constant progress maintains the following distance. Children stay
      // beside the accompanying adult on turns, with separate footprints.
      assert.equal(path.getW(i),path.getW(i-1))
      if (style.getY(i)<.8) {
        assert.ok(style.getY(i-1)>.8)
        assert.equal(path.getX(i),path.getX(i-1))
        assert.ok(path.getZ(i)-path.getZ(i-1)>.8)
        families++
      } else assert.ok(path.getX(i)-path.getX(i-1)>path.getW(i)*.9)
    }
  }
  assert.ok(families>=20 && roles[2]>=15 && roles[4]>=40)
  assert.ok(roles.every(count=>count>0))
  assert.ok(roles.reduce((a,b)=>a+b)>=450 && triangles<=6000)
})

test('two cycling directions have room for full wheelbases on the dedicated track', () => {
  const g = crowd.getObjectByName('Hudson bikeway').geometry
  const {position,path,style} = g.attributes
  const parts = new Set()
  for (let i=0;i<position.count;i++) parts.add(position.getZ(i))
  for (const part of [-5,5,-7,7]) assert.ok(parts.has(part),'missing wheel or pedal leg')
  const tracks = new Map()
  for (let i=0;i<path.count;i++) {
    assert.equal(style.getX(i),6)
    const sign = path.getZ(i), d = -path.getY(i)
    assert.ok(d>125.2 && d<126.4)
    assert.ok(path.getW(i)*600>=4 && path.getW(i)*600<=6)
    if (!tracks.has(sign)) tracks.set(sign,{ d, riders:[] })
    const track = tracks.get(sign)
    assert.equal(track.d,d)
    track.riders.push(path.getX(i))
  }
  assert.ok(tracks.get(-1).d-tracks.get(1).d>.9)
  for (const {riders} of tracks.values()) {
    assert.ok(riders.length>10)
    for (let i=0;i<riders.length;i++) {
      const gap = riders[i]-(i ? riders[i-1] : riders.at(-1)-1)
      assert.ok(gap*600>4)
    }
  }
})

test('continuous walking circuits, seated diners and sightseers stay on the new plaza and L-shaped pier', () => {
  const sections = []
  createEsplanade({},river,sections).updateMatrixWorld(true)
  const paving = sections.flatMap(section=>section.children.filter(m=>m.isMesh &&
    (!m.isInstancedMesh || m.name.endsWith('cafe') || m.name.includes('benches'))))
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
  function grounded(x,d,seated=false) {
    ray.ray.origin.set(x,river+3.8,-d)
    const y = ray.intersectObjects(paving,false)[0]?.point.y
    assert.ok(Math.abs(y-river-2-(seated ? .49 : 0))<.06,'unexpected footing at '+[x,d,y])
  }
  for (const {geometry:g} of blocks) {
    const {path,style} = g.attributes
    for (let i=0;i<path.count;i++) {
      const role = style.getX(i)
      if (role===4 || role===5) grounded(path.getX(i),-path.getY(i),role===4)
    }
  }
  const {width,height,data} = lanes
  const read = i => THREE.DataUtils.fromHalfFloat(data[i])
  let nearMemorial = false, onPier = false
  for (let row=0;row<height;row++) {
    for (let i=0;i<width;i++) {
      const at = 4*(row*width+i), next = 4*(row*width+(i+1)%width)
      const x = read(at), d = 128-read(at+1), dx = read(at+2), dz = read(at+3)
      const step = Math.hypot(read(next)-x,128-read(next+1)-d)
      assert.ok(step>.04 && step<1,'stalled or discontinuous lane')
      assert.ok(Math.abs(Math.hypot(dx,dz)-1)<.005)
      if (Math.hypot(x,d-92)<9) nearMemorial=true
      if (d>190 && x>45) onPier=true
      if (i%16===0) {
        // Sample the walking surface and either side of the lane.
        for (const offset of [-.58,0,.58]) grounded(x-dz*offset,d-dx*offset)
      }
    }
  }
  assert.ok(nearMemorial && onPier)
})
