import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Scene, Mesh, BoxGeometry, SRGBColorSpace, Texture, WebGLRenderTarget } from 'three'
import { prepareWalk, primeWaterfront } from '../src/prepareWalk.js'
import { registerTextures } from '../src/disposeRooms.js'

function fixture(tier, options, parallel = false) {
  const room = new Scene(), river = new Scene(), hudson = new Group()
  hudson.name = 'Hudson'
  river.add(hudson)
  const bay = new Group()
  bay.name = 'Bay'
  hudson.add(bay)
  for (const name of ['Refrigerator','Vanity mirror']) {
    const root = new Group()
    root.visible = false
    root.name = name
    room.add(root)
  }
  const calls = []
  let ready = true, target = null
  const renderer = {
    extensions:{has: () => parallel},
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value },
    compile(root, camera, scene) {
      assert.equal(scene, root === bay ? river : room)
      calls.push([root.name, !!target])
    },
  }
  const warm = prepareWalk(renderer, {}, room, river, {prepare: () => calls.push('stock')}, {tier}, () => ready, options)
  return { warm, calls, renderer, room, setReady(v) { ready = v } }
}

test('idle preparation pauses for input and B1, restores the live target and runs only once', t => {
  const requests = new Set()
  t.mock.method(globalThis, 'setTimeout', callback => { requests.add(callback); return callback })
  t.mock.method(globalThis, 'clearTimeout', callback => requests.delete(callback))
  function step() {
    const [callback] = requests
    requests.delete(callback)
    callback({timeRemaining: () => 0})
  }
  for (const tier of [0,2]) {
    const {warm, calls, renderer, setReady} = fixture(tier)
    warm.schedule()
    warm.schedule()
    assert.equal(requests.size, 1)
    setReady(false)
    step()
    warm.schedule()
    assert.equal(requests.size, 0)
    assert.deepEqual(calls, [])
    setReady(true)
    warm.schedule()
    step()
    assert.deepEqual(calls, ['stock'])
    let disposed = 0
    const seen = new Set()
    const set = renderer.setRenderTarget
    renderer.setRenderTarget = target => {
      if (target && !seen.has(target)) {
        target.addEventListener('dispose', () => disposed++)
        seen.add(target)
      }
      set(target)
    }
    while (requests.size) {
      step()
      assert.equal(renderer.getRenderTarget(), null)
    }
    for (const name of ['Refrigerator','Vanity mirror','Bay']) {
      const paths = calls.slice(1).filter(c => c[0] === name).map(c => c[1]).sort()
      assert.deepEqual(paths, tier === 0 && name !== 'Bay' ? [false,true] : [true])
    }
    warm.schedule()
    assert.equal(requests.size, 0)
    assert.equal(disposed, 1)
  }
  const {warm} = fixture(0)
  warm.schedule()
  warm.dispose()
  assert.equal(requests.size, 0)
})

test('first turn links under cover, then uploads shared static textures once when idle',t=>{
  let next
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  const {room,warm,calls,renderer,setReady}=fixture(3,{primed:true})
  const root=new Group()
  root.name='Lounge'
  room.add(root)
  const map=new Texture({width:4,height:4}), normal=map.clone()
  const mirror=new WebGLRenderTarget(8,8)
  map.needsUpdate=normal.needsUpdate=mirror.texture.needsUpdate=true
  registerTextures(root,map,normal,mirror.texture)
  root.material=[{map,normalMap:normal},{map:mirror.texture}]
  const uploads=[]
  renderer.initTexture=t=>uploads.push(t)
  setReady(false)
  warm.prime()
  assert.deepEqual(calls,[])
  setReady(true)
  warm.prime()
  assert.equal(renderer.getRenderTarget(),null)
  assert.deepEqual(calls,[['Lounge',true]])
  assert.equal(uploads.length,0)
  warm.schedule()
  while(next) {
    const job=next
    next=null
    job({timeRemaining:()=>0})
  }
  assert.deepEqual(uploads,[map,normal])
  mirror.dispose()
})

test('mobile loading primes both eyes before joystick input without changing the scene', t=>{
  let next
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  for (const tier of [0,1,2,3]) {
    const {room,warm,calls,renderer,setReady}=fixture(tier,{
      touch:true,primed:true,companionReady:()=>true,driverReady:()=>true,
      prepareCompanion(){ if (!room.getObjectByName('Companion')) add(room,'Companion') },
      prepareHead(){ if (!room.getObjectByName('Player head')) add(player,'Player head') },
    })
    function add(parent,name) {
      const node=new Group()
      node.name=name
      node.visible=false
      parent.add(node)
      return node
    }
    const apartment=add(room,'Apartment'), player=add(room,'Player')
    const kitchen=add(apartment,'Kitchen')
    add(room,'Shoe closet')
    add(room,'Laundry closet')
    renderer.outputColorSpace=SRGBColorSpace
    renderer.compile=(list,eye,lights)=>{
      assert.equal(lights,room)
      const names=[]
      list.traverse(node=>names.push(node.name))
      for (const name of ['Kitchen','Player head','Companion','Refrigerator','Vanity mirror','Shoe closet'])
        assert.equal(names.filter(n=>n===name).length,1,name)
      if (!renderer.getRenderTarget()) assert.ok(names.includes('Laundry closet'))
      calls.push(renderer.getRenderTarget() ? 'linear' : 'display')
    }
    warm.prime()
    warm.prime()
    setReady(false)
    warm.schedule()
    assert.equal(next,undefined)
    const expected=['stock',...(tier===0 ? ['display'] : tier===1 ? ['display','linear'] : ['linear'])]
    assert.deepEqual(calls,expected)
    assert.equal(kitchen.parent,apartment)
    assert.equal(player.parent,room)
    assert.equal(player.visible,false)
    assert.equal(renderer.getRenderTarget(),null)
    setReady(true)
    warm.schedule()
    while (next) {
      const run=next
      next=undefined
      run({timeRemaining:()=>0})
    }
    assert.deepEqual(calls,expected)
  }
})

test('an unavailable character packet stays lazy and a failed link leaves the active target intact',()=>{
  const {room,warm,renderer}=fixture(1,{
    touch:true,companionReady:()=>false,driverReady:()=>false,
    prepareCompanion(){assert.fail('forced kitchen sculpt')},
    prepareHead(){assert.fail('forced head sculpt')},
  })
  const previous={}
  renderer.setRenderTarget(previous)
  const hidden=room.getObjectByName('Vanity mirror')
  let released=false
  renderer.compile=()=>{
    const target=renderer.getRenderTarget()
    if (target===previous) return
    target.addEventListener('dispose',()=>{ released=true })
    throw Error('link interrupted')
  }
  assert.throws(()=>warm.prime(),/link interrupted/)
  assert.equal(renderer.getRenderTarget(),previous)
  assert.equal(hidden.visible,false)
  assert.equal(hidden.parent,room)
  warm.dispose()
  assert.ok(released)
})

test('waterfront link overlaps construction only on parallel drivers and restores the target on error',()=>{
  const previous = {}
  let target = previous, disposed = false, count = 0, parallel = false
  const renderer = {
    extensions:{has:key=>key==='KHR_parallel_shader_compile' && parallel},
    getRenderTarget:()=>target,
    setRenderTarget:value=>{target = value},
    compile(){
      count++
      assert.equal(target.width,1)
      target.addEventListener('dispose',()=>{disposed=true})
      throw Error('link failed')
    },
  }
  assert.equal(primeWaterfront(renderer),false)
  parallel = true
  assert.throws(()=>primeWaterfront(renderer),/link failed/)
  assert.equal(count,1)
  assert.ok(disposed)
  assert.equal(target,previous)
})

test('idle actor uploads share geometry, never draw, and leave live visibility, counters and shadows alone',t=>{
  let next, uploads=0
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  t.mock.method(globalThis,'clearTimeout',()=>{})
  const actor = new Group()
  actor.name = 'Companion'
  actor.visible = false
  const unique = new Set()
  for (let i=0; i<9; i++) {
    const box = new BoxGeometry()
    unique.add(box)
    actor.add(new Mesh(box),new Mesh(box))
  }
  const {warm,calls,renderer,room} = fixture(0,{
    primed:true, prepareHead(){calls.push('head')}, prepareCompanion(){room.add(actor)},
  })
  for (const name of ['Apartment','Loki']) {
    const root = new Group()
    root.name = name
    room.add(root)
  }
  const shelves = new BoxGeometry()
  unique.add(shelves)
  room.getObjectByName('Refrigerator').add(new Mesh(shelves))
  renderer.info = {autoReset:true}
  renderer.shadowMap = {needsUpdate:true}
  renderer.render=stage=>{
    uploads++
    assert.ok(stage.children.length<=8)
    assert.equal(renderer.getRenderTarget().width,1)
    assert.equal(renderer.info.autoReset,false)
    assert.equal(renderer.shadowMap.needsUpdate,false)
    for (const proxy of stage.children) {
      assert.equal(proxy.material.visible,false)
      assert.ok(unique.delete(proxy.geometry))
    }
  }
  warm.schedule()
  while (next) {
    const job=next
    next=null
    job({timeRemaining:()=>0})
  }
  assert.equal(uploads,3)
  const head = calls.indexOf('head')
  assert.deepEqual(calls.slice(0,head),[
    'stock',['Apartment',false],['Refrigerator',false],['Loki',false],['Vanity mirror',false],['Companion',false],
  ])
  assert.ok(head > 0 && head < calls.findIndex(c=>c[0]==='Companion' && c[1]))
  assert.equal(calls.filter(c=>c[0]==='Companion').length,2)
  assert.ok(!calls.some(c=>c[0]==='Bay'))
  assert.equal(unique.size,0)
  assert.equal(actor.children.length,18)
  assert.equal(actor.visible,false)
  assert.equal(renderer.getRenderTarget(),null)
  assert.ok(renderer.info.autoReset && renderer.shadowMap.needsUpdate)
})

test('phone desk prepares the first right turn during idle time and pauses for input', t => {
  let next
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  const step = () => {
    const fn=next
    next=null
    fn({timeRemaining:()=>0})
  }
  for (const [tier,deskOnly] of [[0,false],[1,false],[2,false],[0,true]]) {
    const {room,warm,calls,setReady} = fixture(tier,{touch:true,primed:true,deskOnly})
    const names = ['PC chassis','Ninja','Shadow','Gathered window blinds']
    for (const name of names) {
      const root = new Group()
      root.name = name
      room.add(root)
    }
    warm.schedule()
    step()
    setReady(false)
    step()
    assert.equal(next,null)
    assert.equal(calls.length,1)
    setReady(true)
    warm.schedule()
    while(next) step()
    assert.equal(calls.filter(call=>call[0]==='PC chassis').length,1)
    const nearby = names.map(name=>[name,false])
    if (deskOnly) assert.deepEqual(calls,nearby)
    else if (tier<=1) assert.deepEqual(calls.slice(0,5),[...nearby,'stock'])
    else assert.equal(calls[0],'stock')
  }
})

test('idle binding discovery only visits linked shaders and skips retired handles', t => {
  let next
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  const {warm,renderer} = fixture(2, {primed:true}, true)
  const visited = []
  const program = (name, ready) => ({program:{}, isReady:()=>ready, getUniforms:()=>visited.push(name)})
  const done = program('linked',true), gone = program('lost',true), pending = program('pending',false)
  gone.program = undefined
  renderer.properties = {get: currentProgram => ({currentProgram})}
  renderer.compile = () => new Set([done,gone,pending])
  warm.schedule()
  while(next){
    const job = next
    next = null
    job({timeRemaining:()=>0})
  }
  assert.deepEqual(visited,['linked'])
})

test('touch Safe Mode shares display programs and only prioritizes a ready worker packet', t => {
  let next
  t.mock.method(globalThis,'setTimeout',fn=>{next=fn;return fn})
  for (const ready of [true,false]) {
    const {warm,calls,renderer,room} = fixture(0,{
      touch:true, companionReady:()=>ready, prepareCompanion(){calls.push('assemble')},
    })
    renderer.outputColorSpace = SRGBColorSpace
    for (const name of ['Apartment','Player','Companion']) {
      const root = new Group()
      root.name = name
      room.add(root)
    }
    warm.schedule()
    while (next) {
      const job = next
      next = null
      job({timeRemaining:()=>0})
    }
    const first = [['Apartment',false],['Refrigerator',false]]
    const actor = ['assemble',['Companion',false]]
    const rest = [['Player',false],['Vanity mirror',false]]
    assert.deepEqual(calls,['stock',...first,...(ready ? [...actor,...rest] : [...rest,...actor]),['Bay',true]])
  }
})
