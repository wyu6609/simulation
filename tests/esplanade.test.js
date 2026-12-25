import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createEsplanade } from '../src/sky/esplanade.js'
import { pierTables } from '../src/sky/grundyPier.js'
import { newportLots } from '../src/sky/newport.js'

const river = -120.4, walk = river+2

test('Exchange Place paving and the L-shaped deck share a datum right up to the open entrance', () => {
  const sections = []
  const shore = createEsplanade({}, river, sections)
  shore.updateMatrixWorld(true)
  const paving = sections.flatMap(s => s.children.filter(m => m.name.endsWith('paving and furniture')))
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0))
  const height = (x,d) => {
    ray.ray.origin.set(x,walk+2,-d)
    return ray.intersectObjects(paving,false)[0]?.point.y
  }
  for (const [x,d] of [
    [299,128], [2,128], [-34,128], [-45,199], [-220,200],
    [-8,92], [7,92], [3,106], [3,115], [-3,120], [0,131.8],
    [0,132], [0,160], [8,185], [16,190], [50,190], [51.5,198],
    [8,204], [27.5,197], [0,207],
  ]) {
    assert.ok(Math.abs(height(x,d)-walk) < .001, 'blocked path at ' + [x,d])
  }
  for (const [x,d] of [[15,142],[-34,164],[-20,152],[14,180],[55,186],[56.5,195],[-61,209],[5,209]]) assert.equal(height(x,d),undefined)
})

test('promenade sections use world bounds, instanced foliage and tables clear of residential podiums', () => {
  for (const mobile of [true,false]) {
    const sections = []
    const shore = createEsplanade({}, river, sections, mobile)
    shore.updateMatrixWorld(true)
    let triangles = 0, tables = 0
    const matrix = new THREE.Matrix4(), p = new THREE.Vector3()
    for (const section of sections) {
      assert.ok(section.boundingBox.containsBox(new THREE.Box3().setFromObject(section)))
      assert.ok(section.boundingBox.max.y < 0)
      for (const mesh of section.children) {
        if (!mesh.isMesh) continue
        const g = mesh.geometry
        triangles += (g.index?.count ?? g.attributes.position.count)*mesh.count/3
        if (!mesh.isInstancedMesh) continue
        if (mesh.name.endsWith('cafe')) tables += mesh.count
        const pos = g.attributes.position
        for (let i=0; i<mesh.count; i++) {
          mesh.getMatrixAt(i,matrix)
          for (let j=0; j<pos.count; j++) {
            p.fromBufferAttribute(pos,j).applyMatrix4(matrix)
            if (p.y > 10.4) continue
            for (const [name,x,d,w,l] of newportLots) {
              assert.ok(Math.abs(p.x-x) >= w/2 || Math.abs(p.z+d) >= l/2, name)
            }
          }
        }
      }
    }
    assert.equal(tables,pierTables.length)
    assert.ok(tables >= 14)
    assert.ok(triangles < (mobile ? 24000 : 27000))
  }
})

test('benches, lamps and bollards share one trim-safe instance buffer with their material IDs intact', () => {
  const shore = createEsplanade({},river,[],true)
  shore.updateMatrixWorld(true)
  const props = shore.getObjectByName('Promenade lamps, benches and bollards')
  const { position, finish } = props.geometry.attributes
  const total = props.count
  assert.ok(props.isInstancedMesh && total > 500 && position.count === 7)
  assert.ok(finish.isInstancedBufferAttribute && finish.count === total)
  const ids = new Set()
  for (let i=0;i<total;i++) ids.add(Math.round(finish.getW(i)*255))
  assert.deepEqual(ids,new Set([0,6,9]))

  const camera = new THREE.PerspectiveCamera(56,.48,.01,1000)
  function draw(x,y,z) {
    camera.lookAt(x,y,z)
    camera.updateMatrixWorld()
    props.onBeforeRender(null,null,camera)
    return props.count
  }
  assert.equal(draw(0,1,0),0)
  const centre = draw(0,walk,-92)
  assert.ok(centre > 0 && centre < total)
  camera.aspect = 12
  camera.updateProjectionMatrix()
  assert.equal(draw(0,walk,-120),total)
})

test('the bronze, granite and beds frame the plaza axis without obstructing its approaches', () => {
  const sections = []
  const shore = createEsplanade({},river,sections)
  shore.updateMatrixWorld(true)
  const court = shore.getObjectByName('Exchange Place Plaza paving and furniture')
  const beds = shore.getObjectByName('Ornamental grasses and flower borders')
  assert.ok(beds.isInstancedMesh && beds.count>300)
  const {position,finish} = court.geometry.attributes
  let peak = 0, granite = 0
  for (let i=0;i<position.count;i++) {
    if (Math.round(finish.getW(i)*255)===8) {
      assert.ok(Math.abs(position.getX(i))<3.5 && Math.abs(position.getZ(i)+92)<2)
      peak = Math.max(peak,position.getY(i))
    }
    if (Math.round(finish.getW(i)*255)===11) granite++
  }
  assert.ok(peak>12 && peak<14)
  assert.ok(granite>100)
  const m = new THREE.Matrix4()
  for (let i=0;i<beds.count;i++) {
    beds.getMatrixAt(i,m)
    const [x,,z] = m.elements.slice(12,15)
    const r = Math.hypot(x,z+92)
    assert.ok(r>14 && r<23)
    if (z<-92) assert.ok(Math.abs(x)>8)
  }
  assert.equal(court.material.uniforms.promenade.value,beds.material.uniforms.promenade.value)
})

test('Safe Mode trims secondary leaf cards at distance and restores their original buffers', () => {
  const tier = { value:3 }
  const shore = createEsplanade({tier},river,[],true)
  const camera = new THREE.OrthographicCamera(-800,800,500,-500,.1,900)
  camera.updateMatrixWorld()
  const cards = []
  shore.traverse(mesh => { if (mesh.name.endsWith(' trees')) cards.push(mesh) })
  const counts = value => {
    tier.value = value
    return cards.map(mesh => {
      mesh.onBeforeRender(null,null,camera)
      return mesh.count
    })
  }
  const full = counts(3)
  const versions = cards.map(m => m.instanceMatrix.version)
  const reduced = counts(0)
  assert.ok(reduced.every((n,i) => n>0 && n<=full[i]))
  const total = list => list.reduce((a,b) => a+b,0)
  assert.ok(total(reduced) < total(full)*.6)
  assert.deepEqual(counts(2), full)
  assert.deepEqual(cards.map(m => m.instanceMatrix.version), versions)
})
