import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createDeskPower } from '../src/deskPower.js'

test('one wall cord, two display leads and the IEC feed all terminate in the tray', () => {
  const tubes = []
  const groups = [new THREE.Group(),new THREE.Group()]
  groups[0].position.set(.015,1.114,.473)
  groups[1].position.set(-.625,1.156,.638)
  groups[1].rotation.y=.49
  const wall = [], strip = []
  const b = {
    group: () => new THREE.Group(),
    box: () => new THREE.Object3D(),
    cyl: () => new THREE.Object3D(),
    put(p, g, c, x,y,z) {
      if (g.isBufferGeometry && g.type==='TubeGeometry') tubes.push(g.parameters.path)
      if (g.type==='CircleGeometry' && g.parameters.radius===.020) {
        if (z < .2) wall.push([x,y])
        else strip.push([x,y])
      }
    },
  }
  const port = new THREE.Vector3(.615,.098,.45)
  createDeskPower(b,port,...groups)
  assert.equal(wall.length,4)
  assert.equal(strip.length,6)
  assert.equal(tubes.length,4)
  assert.ok(tubes[3].getPoint(0).equals(port))
  for (const [i,frame] of groups.entries()) {
    const path = tubes[2-i]
    assert.ok(frame.worldToLocal(path.getPoint(0)).distanceTo(new THREE.Vector3(-.047,-.074,-.083))<.001)
    for (let j=0;j<=100;j++) {
      const p = path.getPoint(j/100)
      if (p.y>.70 && p.y<.764) assert.ok(p.z<.176, 'clear of desktop')
    }
  }
  const [wallFeed,...feeds] = tubes
  const end = wallFeed.getPoint(0)
  assert.ok(wall.some(([x,y])=>Math.hypot(x-end.x,y-end.y)<.001))
  assert.ok(wallFeed.getPoint(1).distanceTo(new THREE.Vector3(.032,.573,.233))<.001)
  const used = new Set()
  for (const p of feeds) {
    const end = p.getPoint(1)
    const slot = strip.findIndex(([x,y])=>Math.hypot(x-end.x,y-end.y)<.001)
    assert.ok(slot>=0 && Math.abs(end.z-.345)<.001)
    used.add(slot)
  }
  assert.equal(used.size,3)
})
