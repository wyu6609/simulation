import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createLookControls} from '../src/lookControls.js'

function setup(t,{touch=true,saved=null,blocked=false}={}){
  const storage=new Map([['apartment',saved]])
  const localStorage={
    getItem(key){if(blocked)throw Error('blocked');return storage.get(key)??null},
    setItem(key,value){if(blocked)throw Error('blocked');storage.set(key,value)}
  }
  class Element extends EventTarget{
    setAttribute(key,value){this[key]=value}
  }
  const nodes={game:{append(node){nodes[node.id]=node}}}
  const document={
    createElement:()=>new Element(),
    getElementById:id=>nodes[id]
  }
  const matchMedia=query=>({matches:touch&&query==='(pointer: coarse)'})
  for(const [key,value] of Object.entries({document,matchMedia,localStorage})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>{
      if(previous)Object.defineProperty(globalThis,key,previous)
      else delete globalThis[key]
    })
  }
  return function visit(key='apartment'){
    for(const id of ['lookSettings','lookValue','sensitivity','invertY'])nodes[id]=new Element()
    nodes.sensitivity.value='1'
    const changes=[]
    const controls=createLookControls({key,onChange:settings=>changes.push(settings)})
    t.after(controls.dismissHint)
    return {...nodes,...controls,changes}
  }
}

test('Settings take effect immediately and survive a reload for this apartment only',t=>{
  const visit=setup(t)
  const {sensitivity,invertY,changes,lookValue}=visit()
  assert.deepEqual(changes[0],{sensitivity:1,invertY:false})
  sensitivity.value='1.7'
  sensitivity.dispatchEvent(new Event('input'))
  assert.equal(lookValue.textContent,'170%')
  assert.equal(sensitivity['aria-valuetext'],'170%')
  assert.deepEqual(changes.at(-1),{sensitivity:1.7,invertY:false})
  sensitivity.dispatchEvent(new Event('change'))
  invertY.checked=true
  invertY.dispatchEvent(new Event('change'))
  assert.deepEqual(changes.at(-1),{sensitivity:1.7,invertY:true})
  assert.deepEqual(visit().changes,[changes.at(-1)])
  assert.deepEqual(visit('other').changes,[changes[0]])
})

test('A dismissed cue is eligible next visit until an actual touch drag',t=>{
  const visit=setup(t)
  const first=visit()
  first.showHint()
  assert.equal(first.lookHint.hidden,false)
  first.dismissHint()
  assert.equal(first.lookHint.hidden,true)
  const next=visit()
  next.showHint()
  assert.equal(next.lookHint.hidden,false)
  next.onTouchLook()
  assert.equal(next.lookHint.hidden,true)
  const learned=visit()
  learned.showHint()
  assert.equal(learned.lookHint.hidden,true)
})

test('The drag cue stays hidden for fine pointers',t=>{
  const session=setup(t,{touch:false})()
  session.showHint()
  assert.equal(session.lookHint.hidden,true)
})

for(const [state,options] of [
  ['malformed JSON',{saved:'broken'}],
  ['invalid values',{saved:'{"sensitivity":-1,"invertY":"false"}'}],
  ['blocked storage',{blocked:true}]
]){
  test('Touch settings stay usable with '+state,t=>{
    const {changes,onTouchLook,invertY}=setup(t,options)()
    assert.deepEqual(changes[0],{sensitivity:1,invertY:false})
    invertY.checked=true
    invertY.dispatchEvent(new Event('change'))
    onTouchLook()
    assert.deepEqual(changes.at(-1),{sensitivity:1,invertY:true})
  })
}

test('Desk guidance can replay after learning the drag gesture and on desktop', t => {
  const visit = setup(t, { touch:false, saved:'{"learned":true}' })
  const session = visit()
  session.showHint()
  assert.equal(session.lookHint.hidden,true)
  session.replayHint()
  assert.equal(session.lookHint.hidden,false)
  session.dismissHint()
  assert.equal(session.lookHint.hidden,true)
  session.replayHint()
  assert.equal(session.lookHint.hidden,false)
  session.onTouchLook()
  assert.equal(session.lookHint.hidden,true)
})

test('The desk cue replays for touch visitors whose onboarding is already complete', t => {
  const session = setup(t, { saved:'{"learned":true}' })()
  session.showHint()
  assert.equal(session.lookHint.hidden,true)
  session.replayHint()
  assert.equal(session.lookHint.hidden,false)
  session.onTouchLook()
  assert.equal(session.lookHint.hidden,true)
  session.replayHint()
  assert.equal(session.lookHint.hidden,false)
})
