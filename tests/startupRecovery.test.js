import test from 'node:test'
import assert from 'node:assert/strict'
import {startupRecovery,startupSetting} from '../src/startupRecovery.js'

const windowMock=(session=new Map(),saved='auto',search='')=>{
  const w=new EventTarget()
  w.sessionStorage={
    getItem:key=>session.get(key)??null,
    setItem:(key,value)=>session.set(key,value),
    removeItem:key=>session.delete(key),
  }
  w.localStorage={getItem:()=>saved}
  w.location={search}
  return w
}
test('an interrupted Auto boot temporarily recovers, but successful frame and ordinary navigation clear it',()=>{
  const session=new Map()
  assert.equal(startupRecovery('auto',windowMock(session),1000).recovered,false)
  const restored=windowMock(session)
  const next=startupRecovery('auto',restored,2000)
  assert.equal(next.recovered,true)
  next.finish()
  next.finish()
  assert.equal(session.size,0)
  const ordinary=windowMock(session)
  assert.equal(startupRecovery('auto',ordinary,3000).recovered,false)
  ordinary.dispatchEvent(new Event('pagehide'))
  assert.equal(session.size,0)
})
test('a pinned mode, old marker or unavailable storage cannot force Safe',()=>{
  const session=new Map()
  startupRecovery('auto',windowMock(session),1000)
  assert.equal(startupRecovery('high',windowMock(session),2000).recovered,false)
  assert.equal(startupRecovery('auto',windowMock(session),2_000_000).recovered,false)
  const blocked=windowMock()
  Object.defineProperty(blocked,'sessionStorage',{get(){throw Error('disabled')}})
  const recovery=startupRecovery('auto',blocked)
  assert.equal(recovery.recovered,false)
  recovery.finish()
})
test('explicit links and saved settings retain priority',()=>{
  assert.equal(startupSetting('ultra-low',windowMock(undefined,'high','?quality=medium')),'medium')
  assert.equal(startupSetting('ultra-low',windowMock(undefined,'high')),'ultra-low')
  assert.equal(startupSetting(undefined,windowMock(undefined,'low')),'low')
  assert.equal(startupSetting(undefined,windowMock(undefined,null)),'auto')
  assert.equal(startupSetting(undefined,windowMock(undefined,'high','?quality=invalid')),'high')
  assert.equal(startupSetting(undefined,windowMock(undefined,'high','?quality=auto')),'auto')
})
