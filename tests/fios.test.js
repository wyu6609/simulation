import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFios } from '../src/fios.js'

test('Fios devices sit on the rear raceway above the refrigerator, clear of doors and crown',()=>{
  const boxes = []
  buildFios({zone(){}, shadow(){}, box(color,x,y,z,w,h,d) {
    boxes.push({color,back:z+d/2,front:z-d/2,bottom:y-h/2,top:y+h/2})
  }})
  for (const b of boxes) {
    assert.ok(b.front>=7.39 && b.back<=7.6+1e-6)
    assert.ok(b.bottom>=2.5-1e-6 && b.top<2.7825)
  }
  const cases = boxes.filter(b=>b.color===0xf6f5f1 || b.color===0x373841)
  const raceway = boxes[0]
  assert.equal(cases.length,2)
  assert.equal(raceway.back,7.6)
  for (const device of cases) assert.ok(Math.abs(device.back-raceway.front)<1e-6)
})
