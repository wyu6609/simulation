import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareWallpaper,restoreWallpaper} from '../src/wallpaperWorker.js'

test('first visit records eligibility, repeat early draw terminates the optional worker',()=>{
  const originalWorker=globalThis.Worker,originalCanvas=globalThis.OffscreenCanvas
  let starts=0,stops=0,value
  const storage={getItem:()=>value,setItem:(key,next)=>{value=next}}
  try{
    globalThis.Worker=class {constructor(){starts++}terminate(){stops++}}
    globalThis.OffscreenCanvas=class {}
    const take=prepareWallpaper(true,storage)
    assert.equal(starts,0)
    assert.equal(value,undefined)
    assert.equal(take(),null)
    assert.equal(value,'1')
    const take2=prepareWallpaper(true,storage)
    assert.equal(starts,1)
    assert.equal(take2(),null)
    assert.equal(stops,1)
    assert.equal(take2(),null)
    assert.equal(stops,1)
    assert.equal(prepareWallpaper(true,{getItem(){throw Error('denied')}})(),null)
    assert.equal(starts,1)
  }finally{
    globalThis.Worker=originalWorker
    globalThis.OffscreenCanvas=originalCanvas
  }
})

test('invalid transferred wallpaper closes every bitmap before local fallback',()=>{
  let closed=0
  const bitmap={width:1,height:1,close(){closed++}}
  assert.equal(restoreWallpaper({sky:{bitmap},meadow:{bitmap}}),null)
  assert.equal(closed,2)
})\n