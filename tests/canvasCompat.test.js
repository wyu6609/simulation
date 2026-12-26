import test from 'node:test'
import assert from 'node:assert/strict'
import {roundedRect,imageReady,fontReady} from '../src/canvasCompat.js'
test('rounded path forwards native calls and draws clamped circular corners on older canvas',()=>{
  let native
  const modern={roundRect(...args){native=args}}
  roundedRect(modern,5,7,20,8,6)
  assert.deepEqual(native,[5,7,20,8,6])
  const path=[]
  const old=Object.fromEntries(['moveTo','arcTo','closePath'].map(k=>[k,(...args)=>path.push([k,...args])]))
  roundedRect(old,5,7,20,8,6)
  assert.deepEqual(path,[['moveTo',9,7],['arcTo',25,7,25,15,4],['arcTo',25,15,5,15,4],
    ['arcTo',5,15,5,7,4],['arcTo',5,7,25,7,4],['closePath']])
})
test('optional image and font readiness preserve loading on partial browser APIs',async()=>{
  const ready=new EventTarget()
  ready.complete=true
  await imageReady(ready)
  const pending=new EventTarget()
  pending.complete=false
  let loaded=false
  const waiting=imageReady(pending).then(()=>loaded=true)
  await Promise.resolve()
  assert.equal(loaded,false)
  pending.dispatchEvent(new Event('load'))
  await waiting
  assert.equal(loaded,true)
  const failed=new EventTarget()
  failed.complete=true
  failed.decode=()=>Promise.reject(Error('unsupported'))
  await imageReady(failed)
  let font
  await fontReady('test',{load(s){font=s}})
  assert.equal(font,'test')
  await fontReady('test',undefined)
  await assert.rejects(fontReady('test',{load(){throw Error('unavailable')}}),/unavailable/)
})
