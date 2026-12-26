import test from 'node:test'
import assert from 'node:assert/strict'
import { optionalAnimation,setLeafInert } from '../src/uiCompat.js'

test('optional animation works normally and fails open when missing or rejected',()=>{
  const result={cancel(){}}
  assert.equal(optionalAnimation({animate:()=>result},[],{}),result)
  assert.equal(optionalAnimation({},[],{}),null)
  assert.equal(optionalAnimation({animate(){throw Error('unsupported')}},[],{}),null)
})

test('leaf inert fallback restores exact tab index on repeated toggles',()=>{
  const attrs=new Map([['tabindex','0']])
  const node={
    getAttribute:k=>attrs.get(k)??null,
    setAttribute:(k,v)=>attrs.set(k,v),
    removeAttribute:k=>attrs.delete(k),
    toggleAttribute:(k,v)=>v ? attrs.set(k,'') : attrs.delete(k),
    set tabIndex(v){attrs.set('tabindex',String(v))}
  }
  setLeafInert(node,true)
  assert.equal(attrs.get('tabindex'),'-1')
  assert.equal(attrs.get('aria-hidden'),'true')
  assert.ok(attrs.has('inert'))
  setLeafInert(node,true)
  setLeafInert(node,false)
  assert.equal(attrs.get('tabindex'),'0')
  assert.ok(!attrs.has('aria-hidden')&&!attrs.has('inert'))
  const native={inert:false}
  setLeafInert(native,true)
  assert.ok(native.inert)
  setLeafInert(native,false)
  assert.ok(!native.inert)
})
