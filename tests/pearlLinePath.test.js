import test from 'node:test'
import assert from 'node:assert/strict'
import { CurvePath, LineCurve3, Vector3, TubeGeometry } from 'three'
import { ParkedLinePath } from '../src/garage/pearlBatch.js'

test('immutable parked tubing matches Three line samples, including unequal and zero-length segments',()=>{
  for(const points of [
    [[-2.14,.5,.92],[-1.8,.6,.84],[-1.8,.6,.84],[-.4,.73,-.04],[.5,1.1,.46]],
    [[.000001,-.56,1.25],[.000002,-.55,1.250009],[.56,.7,-.88]],
    [[0,0,0],[.25,0,0],[.25,.25,0],[.25,.25,.25]],
  ]) {
    const original=new CurvePath()
    for(let i=1;i<points.length;i++) original.add(new LineCurve3(new Vector3(...points[i-1]),new Vector3(...points[i])))
    const candidate=new ParkedLinePath(points)
    assert.equal(candidate.getLength(),original.getLength())
    for(let i=0;i<=200;i++){
      const t=i/200
      assert.deepEqual(candidate.getPoint(t).toArray(),original.getPoint(t).toArray())
      assert.deepEqual(candidate.getPointAt(t).toArray(),original.getPointAt(t).toArray())
    }
    const a=new TubeGeometry(original,48,.004,6,false),b=new TubeGeometry(candidate,48,.004,6,false)
    for(const name of ['position','normal','uv'])assert.deepEqual(b.attributes[name].array,a.attributes[name].array)
    assert.deepEqual(b.index.array,a.index.array)
  }
})
