import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createWindowPass } from '../src/sky/view.js'
import { behindSeatedDesk, deskDepth } from '../src/sky/deskDepth.js'
import { windowCache } from '../src/sky/windowCache.js'
import { deskChair, seatedEyeOffset, deskSwivel } from '../src/navigation.js'
import { deskSweep } from '../src/deskSweep.js'

function fixture() {
  const room = new T.Scene(), exterior = new T.Scene()
  const hudson = new T.Group(), mask = new T.Object3D(), tower = new T.Group()
  exterior.add(hudson)
  hudson.name = 'Hudson'
  hudson.userData.lowPower = true
  hudson.userData.buildings = [tower]
  tower.visible = false
  mask.name = 'Desk depth mask'
  hudson.add(mask,tower)
  const camera = new T.PerspectiveCamera(65,390/844,.018,3000)
  camera.position.set(0,1.62,.7)
  const trace = { captures:0, direct:0, sampled:0, rooms:0, width:390, height:844 }
  const renderer = {
    shadowMap:{needsUpdate:true},
    getDrawingBufferSize:v=>v.set(trace.width,trace.height),
    setScissor(rect) { trace.rect = rect }, setScissorTest:on=>{trace.clipped=on},
    getRenderTarget:()=>trace.target,
    setRenderTarget:target=>{trace.target=target},
    clearDepth:()=>{trace.cleared=true},
    render(scene,eye) {
      if (scene===room) {
        assert.ok(!trace.clipped && !trace.target)
        assert.ok(mask.visible && renderer.shadowMap.needsUpdate)
        const pane = room.getObjectByName('Cached waterfront')
        if (pane?.visible) {
          assert.ok(hudson.userData.tier<=1)
          assert.ok(!trace.cleared && pane.material.depthTest && !pane.material.depthWrite)
          assert.ok(pane.renderOrder > 4 && !pane.material.transparent)
          assert.match(pane.material.vertexShader,/gl_Position = vec4\(position.xy,1.,1.\)/)
          pane.onBeforeRender(renderer)
          assert.ok(trace.clipped)
          trace.pane = pane
          if (trace.failPane) throw Error('pane interrupted')
          trace.sampled++
          trace.mapping = pane.material.uniforms.mapping.value
          pane.onAfterRender(renderer)
          assert.ok(!trace.clipped)
        } else assert.ok(trace.cleared)
        trace.rooms++
      } else if (scene===exterior && trace.target) {
        trace.captures++
        trace.source = eye.clone()
        trace.image = trace.target
        assert.ok(!mask.visible && !trace.clipped)
        assert.equal(trace.target.texture.colorSpace,T.SRGBColorSpace)
        if (trace.fail) throw Error('capture failed')
      } else if (scene===exterior) {
        trace.direct++
        assert.ok(trace.clipped && mask.visible)
      } else {
        assert.ok(!trace.target && trace.clipped && !scene.material.depthTest)
        trace.sampled++
        trace.mapping = scene.material.uniforms.mapping.value
      }
    },
  }
  const pass = createWindowPass(renderer,room,exterior)
  function draw(time, updateShore) {
    hudson.userData.skyTime = time
    camera.updateMatrixWorld()
    trace.cleared = false
    pass(camera, updateShore)
  }
  return { hudson, mask, camera, tower, renderer, trace, draw, pass }
}

test('Low only caches distant frames, maps turns to the correct rays and refreshes the waterfront',()=>{
  const { camera, draw, trace } = fixture()
  draw(0)
  for (let i=1; i<60; i++) {
    camera.rotation.set(.005*Math.sin(i),.008*Math.cos(i),0,'YXZ')
    draw(i/60)
    const world = new T.Vector3(17,21,-400)
    const current = world.clone().project(camera)
    const expected = world.clone().project(trace.source)
    const uv = new T.Vector4(current.x,current.y,1,1).applyMatrix4(trace.mapping)
    assert.ok(Math.abs(uv.x/uv.w-expected.x)<1e-6)
    assert.ok(Math.abs(uv.y/uv.w-expected.y)<1e-6)
  }
  assert.equal(trace.captures,12)
  assert.equal(trace.sampled,60)
  assert.equal(trace.rooms,60)
})

test('Low refreshes for new geometry, parallax and orientation, and fast turns without linking direct shaders',()=>{
  const { hudson, camera, tower, trace, draw } = fixture()
  draw(0)
  tower.visible = true
  draw(.01)
  camera.position.x += .16
  draw(.02)
  trace.width = 844
  trace.height = 390
  camera.aspect = 844/390
  camera.updateProjectionMatrix()
  draw(.03)
  assert.equal(trace.captures,4)
  assert.ok(trace.image.width>trace.image.height)
  camera.rotation.y = .28
  draw(.04)
  assert.equal(trace.direct,0)
  assert.equal(trace.captures,5)
  draw(.05)
  assert.equal(trace.captures,5)
  let disposed = false
  trace.image.addEventListener('dispose',()=>{ disposed=true })
  hudson.userData.lowPower = false
  draw(.06)
  assert.ok(disposed)
  assert.equal(trace.direct,1)
})

test('a failed waterfront capture restores the main target, mask and shadow state before retry',()=>{
  const { draw, trace, mask, renderer } = fixture()
  trace.fail = true
  assert.throws(()=>draw(0),/capture failed/)
  assert.ok(mask.visible && !trace.target && !trace.clipped && renderer.shadowMap.needsUpdate)
  trace.fail = false
  draw(.01)
  assert.equal(trace.captures,2)
  assert.equal(trace.rooms,1)
})

test('tier zero skips traffic work on reused frames and releases its capture on teardown',()=>{
  const { hudson, camera, draw, trace, pass } = fixture()
  let prepared = 0, released = false, reflection = false
  hudson.userData.tier = 0
  hudson.userData.prepareOutdoor = () => prepared++
  hudson.userData.disposeReflection = () => {reflection=true}
  draw(0)
  const firstWidth = trace.image.width
  draw(.10)
  assert.equal(prepared,1)
  draw(.13)
  assert.equal(prepared,2)
  hudson.userData.tier = 1
  draw(.14)
  assert.ok(trace.image.width>firstWidth)
  camera.rotation.y = .2
  draw(.15)
  assert.equal(trace.direct,0)
  assert.equal(trace.captures,4)
  assert.equal(prepared,4)
  trace.image.addEventListener('dispose',()=>{released=true})
  pass.dispose()
  assert.ok(released && reflection)
})

test('Medium keeps native texel centres, reprojects slow pans and restores the HDR target',()=>{
  const { trace, camera, renderer, hudson, draw } = fixture()
  hudson.userData.lowPower = false
  hudson.userData.tier = 2
  const hdr = new T.WebGLRenderTarget(390,844,{type:T.HalfFloatType})
  const previous = renderer.render
  trace.target = hdr
  renderer.render = (scene,eye) => {
    if (trace.target!==hdr) return previous(scene,eye)
    trace.target = null
    try { previous(scene,eye) } finally { trace.target = hdr }
  }
  draw(0)
  assert.equal(trace.target,hdr)
  assert.equal(trace.sampled,1)
  assert.ok(trace.image.width>trace.width && trace.image.height>trace.height)
  const xOffset = (trace.image.width-trace.width)/2
  const yOffset = (trace.image.height-trace.height)/2
  assert.ok(Number.isInteger(xOffset) && Number.isInteger(yOffset))
  for (const [x,y] of [[0,0],[109,412],[389,843]]) {
    const ray = new T.Vector4(2*(x+.5)/trace.width-1,2*(y+.5)/trace.height-1,1,1)
    ray.applyMatrix4(trace.mapping)
    assert.ok(Math.abs(.5*(1+ray.x/ray.w)*trace.image.width - (x+.5+xOffset)) < 1e-6)
    assert.ok(Math.abs(.5*(1+ray.y/ray.w)*trace.image.height - (y+.5+yOffset)) < 1e-6)
  }
  for (let i=1; i<60; i++) {
    camera.rotation.y = .04*Math.sin(i*.15)
    draw(i/60)
  }
  assert.equal(trace.captures,20)
  assert.equal(trace.sampled,60)
  assert.equal(trace.rooms,60)
  assert.equal(trace.target,hdr)
  hudson.userData.tier = 3
  draw(1)
  assert.equal(trace.direct,1)
  hdr.dispose()
})

test('a slow capture does not force a phone into recapturing on every slow frame',()=>{
  const { hudson, draw, trace, camera } = fixture()
  hudson.userData.lowPower = false
  hudson.userData.tier = 2
  for (let i=0; i<16; i++) {
    camera.rotation.y = .006*i
    draw(i/16)
  }
  assert.equal(trace.captures,8)
  assert.equal(trace.sampled,16)
  camera.rotation.y += .4
  draw(1)
  assert.equal(trace.direct,1)
})


test('normal-speed walking permits a cheap recovery frame after a slow capture at every mobile tier',()=>{
  for (const tier of [0,1,2]) {
    for (const dt of [.05,1/15,.085]) {
      const { hudson, camera, draw, trace } = fixture()
      hudson.userData.tier = tier
      for (let i=0; i<8; i++) {
        camera.position.z = .4+i*2.15*dt
        draw(i*dt)
      }
      assert.equal(trace.captures,4)
      assert.equal(trace.sampled,8)
      camera.position.z += .32
      draw(8*dt)
      assert.equal(trace.captures,5)
    }
  }
})

test('ordinary pans near the window reuse padded pixels and only Medium bypasses the cache on rapid turns',()=>{
  for (const tier of [0,1,2]) {
    const { hudson, camera, draw, trace } = fixture()
    hudson.userData.tier = tier
    for (let i=0; i<8; i++) {
      camera.rotation.y = i*.031
      draw(i/30)
    }
    assert.ok(trace.captures<=4)
    assert.equal(trace.sampled,8)
    camera.rotation.y += .3
    draw(8/30)
    assert.equal(trace.direct,tier===2 ? 1 : 0)
    draw(9/30)
    assert.equal(trace.sampled,tier===2 ? 9 : 10)
  }
})

test('partial captures clip hidden pixels and never expose stale borders while the visible pane grows',()=>{
  for (const tier of [0,1,2]) {
    const { hudson, camera, draw, trace } = fixture()
    hudson.userData.tier = tier
    camera.position.set(-2.6,1.62,3)
    camera.rotation.y = .4
    draw(0)
    const target = trace.image
    assert.ok(target.scissorTest && target.scissor.z < target.width*.6)
    let resized = false
    target.addEventListener('dispose',()=>{ resized=true })
    for (let i=1;i<=45;i++) {
      camera.rotation.set(.13*Math.sin(i*.1),.4-i*.014,0,'YXZ')
      camera.position.x += .023
      draw(i/60)
      const rect = trace.rect, crop = target.scissor
      for (const x of [rect.x,rect.x+rect.z]) for (const y of [rect.y,rect.y+rect.w]) {
        const ray = new T.Vector4(2*x/trace.width-1,2*y/trace.height-1,1,1).applyMatrix4(trace.mapping)
        const u = (.5+.5*ray.x/ray.w)*target.width
        const v = (.5+.5*ray.y/ray.w)*target.height
        assert.ok(u>crop.x && u<crop.x+crop.z && v>crop.y && v<crop.y+crop.w)
      }
    }
    assert.equal(trace.sampled,46)
    camera.position.z = .5
    camera.rotation.set(0,0,0)
    draw(.8)
    draw(.82)
    assert.equal(trace.image,target)
    assert.ok(!resized && !target.scissorTest)
  }
})

test('a sliver of glass on a low tier reuses the same linear output variant',()=>{
  for (const tier of [0,1]) {
    const { hudson,camera,draw,trace } = fixture()
    hudson.userData.tier = tier
    camera.position.set(-2.6,1.62,4.2)
    camera.rotation.y = .43
    draw(0)
    assert.ok(trace.rect.z>0 && trace.rect.z*trace.rect.w < trace.width*trace.height*.18)
    assert.equal(trace.direct,0)
    assert.equal(trace.sampled,1)
    assert.ok(trace.image.scissorTest)
  }
})

test('approaching the sill captures soon-visible shore batches without changing room culling', () => {
  const { hudson, tower, renderer, trace, camera, draw } = fixture()
  hudson.userData.tier = 2
  camera.position.set(-1.8,1.62,3)
  camera.rotation.x = -.46
  tower.boundingBox = new T.Box3(new T.Vector3(-10,-120,-209), new T.Vector3(10,-112,-205))
  const captured = []
  const render = renderer.render
  renderer.render = (scene, eye) => {
    if (trace.target) captured.push(tower.visible)
    render(scene,eye)
  }
  draw(0)
  camera.position.z = 2.82
  draw(.1)
  assert.deepEqual(captured, [false,true])
  assert.ok(!tower.visible)
  tower.visible = true
  camera.position.z = 2.77
  draw(.1 + 1/60)
  assert.equal(trace.captures,2)
  assert.equal(trace.sampled,3)
  assert.ok(tower.visible)

  // An interrupted capture must not leave additional batches enabled.
  camera.position.z = 2.67
  tower.visible = false
  trace.fail = true
  assert.throws(() => draw(.2), /capture failed/)
  assert.equal(captured.at(-1), true)
  assert.ok(!tower.visible)
})

function checkEdges(trace,camera) {
  const target = trace.image, vp = target.viewport, rect = trace.rect, crop = target.scissor
  for (const x of [rect.x,rect.x+rect.z]) for (const y of [rect.y,rect.y+rect.w]) {
    const ray = new T.Vector4(2*x/trace.width-1,2*y/trace.height-1,1,1)
    const uv = ray.clone().applyMatrix4(trace.mapping)
    const u = (.5+.5*uv.x/uv.w)*target.width
    const v = (.5+.5*uv.y/uv.w)*target.height
    assert.ok(u>crop.x && u<crop.x+crop.z && v>crop.y && v<crop.y+crop.w)
    ray.applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld)
      .applyMatrix4(trace.source.matrixWorldInverse).applyMatrix4(trace.source.projectionMatrix)
    assert.ok(Math.abs(vp.x+vp.z*(.5+.5*ray.x/ray.w)-u)<1e-6)
    assert.ok(Math.abs(vp.y+vp.w*(.5+.5*ray.y/ray.w)-v)<1e-6)
  }
}

test('Safe Mode leads portrait swipes and reversals without resizing or shifting the window view', () => {
  const { hudson,camera,draw,trace } = fixture()
  hudson.userData.tier = 0
  trace.width = 336
  trace.height = 728
  let resized = false
  for (let i=0; i<=24; i++) {
    const step = Math.min(i,24-i)
    camera.rotation.set(-.15,(step-6)*.041,0,'YXZ')
    if (i%2) {
      const q = camera.quaternion
      q.set(-q.x,-q.y,-q.z,-q.w)
    }
    draw(i/60)
    const target = trace.image
    if (!i) target.addEventListener('dispose',()=>{resized=true})
    assert.ok(target.width*target.height<=200000)
    checkEdges(trace,camera)
  }
  assert.equal(trace.sampled,25)
  assert.ok(trace.captures<=9)
  draw(1)
  assert.equal(trace.image.viewport.z,Math.round(trace.width*.72))
  assert.ok(!resized)
})

test('small constrained viewports reuse walking steps but still refresh on a jump or recovery', () => {
  const { hudson,camera,draw,trace } = fixture()
  hudson.userData.tier = 0
  hudson.userData.constrained = true
  trace.width = 216
  trace.height = 460
  draw(0)
  camera.position.x += .22
  draw(.105)
  assert.equal(trace.captures,1)
  camera.position.x += .1
  draw(.11)
  assert.equal(trace.captures,2)
  hudson.userData.constrained = false
  camera.position.x += .22
  draw(.215)
  assert.equal(trace.captures,3)
})

test('Safe Mode reuses landscape captures through 20 Hz turns without stale corners', () => {
  const { hudson,camera,draw,trace } = fixture()
  hudson.userData.tier = 0
  hudson.userData.constrained = true
  trace.width = 425
  trace.height = 203
  camera.aspect = 844 / 390
  camera.fov = 69
  camera.updateProjectionMatrix()
  let resized = false
  for (let i=0; i<32; i++) {
    const step = Math.min(i,31-i)
    camera.rotation.set(-.15,.095*(step-9),0,'YXZ')
    draw(i/20)
    const target = trace.image
    if (!i) target.addEventListener('dispose',()=>{resized=true})
    assert.ok(target.width*target.height<=200000)
    checkEdges(trace,camera)
  }
  assert.equal(trace.sampled,32)
  assert.ok(trace.captures<=19)
  assert.ok(!resized)
})

test('the cached far-plane draw never leaks to another camera or a standalone blit', () => {
  const { hudson,renderer,trace,draw,pass } = fixture()
  hudson.userData.tier = 0
  trace.failPane = true
  assert.throws(()=>draw(0), /pane interrupted/)
  const pane = trace.pane
  assert.ok(!trace.clipped && !pane.visible && renderer.shadowMap.needsUpdate)
  trace.failPane = false
  draw(.01)
  assert.equal(trace.sampled,1)
  assert.ok(!pane.visible && !trace.cleared)
  hudson.userData.tier = 1
  draw(.02)
  assert.equal(trace.sampled,2)
  assert.ok(pane.parent && !pane.visible && !trace.cleared)
  hudson.userData.tier = 2
  hudson.userData.lowPower = false
  draw(.025)
  assert.ok(!pane.parent && trace.cleared)
  hudson.userData.lowPower = true
  hudson.userData.tier = 0
  draw(.03)
  assert.equal(trace.pane,pane)
  assert.ok(pane.parent && !pane.visible)
  pass.dispose()
  assert.equal(pane.parent,null)
})

test('Safe Mode desk refreshes distant traffic at 4 Hz, keeping the room and turns live',()=>{
  const { hudson, camera, tower, trace, draw } = fixture()
  hudson.userData.tier = 0
  hudson.userData.atDesk = true
  for (let i=0;i<60;i++) draw(i/60)
  assert.equal(trace.captures,4)
  assert.equal(trace.rooms,60)
  camera.rotation.y = .4
  draw(1.01)
  assert.equal(trace.captures,5)
  tower.visible = true
  draw(1.02)
  assert.equal(trace.captures,6)
  hudson.userData.atDesk = false
  draw(1.16)
  assert.equal(trace.captures,7)
})

test('ordinary seated pans reuse the panorama at 30, 60 and 120 Hz while slow pans keep the sharp crop',()=>{
  for (const tier of [0,1]) for (const hz of [30,60,120]) for (const speed of [.4,.9,1.4]) {
    const {hudson,camera,trace,draw,pass} = fixture()
    Object.assign(hudson.userData,{tier,atDesk:tier===0,seatedWindow:true,startingAtDesk:true})
    trace.width=318
    trace.height=668
    camera.aspect=trace.width/trace.height
    camera.fov=110
    camera.updateProjectionMatrix()
    function pose(yaw) {
      const swivel=deskSwivel(yaw)
      camera.position.set(deskChair.x-seatedEyeOffset*Math.sin(swivel),1.229,deskChair.z-seatedEyeOffset*Math.cos(swivel))
      camera.rotation.set(-.147,yaw,0,'YXZ')
    }
    pose(0)
    draw(0)
    const wide=trace.image
    hudson.userData.startingAtDesk=false
    draw(.77)
    const crop=trace.image
    assert.notEqual(wide,crop)
    const initial=trace.captures
    let checks=0
    const updateShore=()=>{ checks++ }
    for(let i=1;i<=2*hz;i++){
      // A steady sweep with reversals at +/- .72 radians.
      const t=i/hz
      pose(.72*Math.asin(Math.sin(speed*t/.72)))
      draw(.77+t,updateShore)
      if (speed===.4 || t>=.08) assert.equal(trace.image,speed===.4 ? crop : wide)
    }
    if (speed===.4) assert.equal(checks,2*hz)
    else {
      assert.ok(checks<=Math.ceil(.08*hz))
      assert.ok(trace.captures-initial <= (tier===0 ? 8 : 12))
    }
    assert.equal(trace.rooms,2+2*hz)
    assert.equal(trace.direct,0)
    draw(3.2)
    assert.equal(trace.image,crop)
    pass.dispose()
  }
})

test('desk motion ignores jitter and quaternion sign flips and forgets prior seats and time resets',()=>{
  const sweep=deskSweep(), orientation=new T.Quaternion(), axis=new T.Vector3(0,1,0)
  function sample(yaw,t,sign=1) {
    orientation.setFromAxisAngle(axis,yaw)
    if (sign<0) orientation.set(0,-orientation.y,0,-orientation.w)
    return sweep.update(orientation,t,.18)
  }
  for (let i=0;i<120;i++) assert.equal(sample(i%2 ? .012 : -.012,i/120,i%3 ? 1 : -1),false)
  assert.equal(sample(.2,1),true)
  assert.equal(sample(.2,1.17),true)
  assert.equal(sample(.2,1.19),false)
  assert.equal(sample(.4,1.2),true)
  sweep.reset()
  assert.equal(sample(1,1.21),false)
  assert.equal(sample(.8,1.22),true)
  assert.equal(sample(.6,0),false)
  assert.equal(sample(.6,.01),false)
})

// Exercise the actual chair swivel circle, not just a stationary camera.
test('rapid seated turns use a bounded panoramic capture in portrait and landscape',()=>{
  for (const tier of [0,1]) for (const pressure of [false,true]) for (const [width,height] of [[336,728],[728,336],[226,490],[490,226]]) {
    const { hudson,camera,trace,draw,pass,tower,renderer } = fixture()
    hudson.userData.tier = tier
    hudson.userData.atDesk = tier===0 || pressure
    hudson.userData.constrained = pressure
    hudson.userData.seatedWindow = true
    trace.width = width
    trace.height = height
    camera.aspect = width/height
    camera.updateProjectionMatrix()
    tower.boundingBox = new T.Box3(new T.Vector3(190,3,-300),new T.Vector3(200,10,-290))
    const render = renderer.render
    let capturedTower = false, panorama, narrowChecks = 0
    const updateShore = () => { narrowChecks++; tower.visible = false }
    renderer.render = (scene, eye) => {
      if (trace.target?.width === (pressure && width*height<145000 ? 512 : tier===0 || pressure ? 768 : 1024)) {
        capturedTower ||= tower.visible
        panorama = trace.target
      }
      return render(scene,eye)
    }
    function pose(yaw,pitch=0) {
      camera.rotation.set(pitch,yaw,0,'YXZ')
      camera.position.set(.015-.195*Math.sin(yaw),1.295,1.455-.195*Math.cos(yaw))
    }
    pose(0)
    draw(0, updateShore)
    assert.equal(narrowChecks,1)
    const crop = trace.image
    for (let i=1;i<=48;i++) {
      // Three complete left-right swipes, adding vertical movement.
      pose(.85*Math.sin(i*2*Math.PI*3/48),.2*Math.cos(i*.4))
      draw(i/30, updateShore)
      assert.equal(narrowChecks,1)
      assert.ok(!tower.visible,'panorama leaked culling state into room')
      assert.equal(trace.image,panorama)
      // Every visible ray through the lounge glass must land safely in
      // the captured image, even when the screen rectangle hits a wall.
      for (const x of [-3.48,-2,-1,0,1,2,3.45]) for (const y of [.01,1,2,2.9]) {
        const clip = new T.Vector4(x,y,0,1)
          .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        if (clip.w<=0 || Math.abs(clip.x)>clip.w || Math.abs(clip.y)>clip.w) continue
        const uv = new T.Vector4(clip.x/clip.w,clip.y/clip.w,1,1).applyMatrix4(trace.mapping)
        assert.ok(uv.w>0 && Math.abs(uv.x/uv.w)<1 && Math.abs(uv.y/uv.w)<1,'visible glass ray outside panorama')
      }
    }
    assert.ok(capturedTower, 'missing previously culled skyline geometry')
    assert.ok(trace.captures <= (pressure ? 6 : tier===0 ? 8 : 14), 'panorama recaptured during camera turns')
    assert.equal(trace.rooms,49)
    assert.equal(trace.sampled,49)
    assert.equal(trace.direct,0)
    assert.ok(panorama.width*panorama.height <= (pressure && width*height<145000 ? 81920 : tier===0 ? 200000 : 420000))
    // Settle at the desk: restore the sharp crop at the original rate.
    pose(0)
    draw(2.4, updateShore)
    assert.equal(narrowChecks,2)
    assert.equal(trace.image,crop)
    let released = false
    panorama.addEventListener('dispose',()=>{ released=true })
    // Standing while looking away cannot rely on another waterfront draw.
    pass.releaseSeat()
    assert.ok(released)
    hudson.userData.seatedWindow = false
    hudson.userData.atDesk = false
    camera.position.set(-1.8,1.62,.4)
    draw(2.5, updateShore)
    assert.equal(narrowChecks,3)
    assert.equal(trace.image,crop)
    pass.dispose()
  }
})

test('the cached desk mask leaves edge traffic visible and never leaks into a walking capture',()=>{
  const screen = new T.Mesh(new T.PlaneGeometry(.898,.374))
  screen.position.set(.015,1.114,.475)
  const mask = deskDepth({screen,portrait:screen})
  const full = {...mask.geometry.drawRange}
  const hudson = new T.Group(), pier = new T.Group()
  hudson.add(mask,pier)
  pier.boundingBox = new T.Box3(new T.Vector3(-10,-118,-180),new T.Vector3(5,-110,-156))
  Object.assign(hudson.userData,{buildings:[pier],tier:0,seatedWindow:true,startingAtDesk:true})
  const cache = windowCache(hudson)
  const eye = new T.PerspectiveCamera(108,375/667,.018,48)
  eye.position.set(.015,1.229,1.26)
  const size = new T.Vector2(375,667), rect = new T.Vector4(0,0,375,667)
  const boat = new T.Box3(new T.Vector3(-20,-128,-870),new T.Vector3(20,-110,-810))
  const edge = boat.clone().translate(new T.Vector3(530,0,0))
  let target, fail = true
  const renderer = {
    getRenderTarget:()=>target,
    setRenderTarget:value=>{target=value},
    render(){
      assert.equal(mask.visible,hudson.userData.seatedWindow)
      if (mask.visible) assert.equal(mask.geometry.drawRange.count,12)
      if (hudson.userData.startingAtDesk) assert.equal(pier.visible,false)
      if (fail) throw Error('interrupted')
    },
  }
  hudson.userData.prepareOutdoor = (w,h,covered)=>{
    if (hudson.userData.seatedWindow) {
      assert.ok(covered(boat))
      assert.ok(!covered(edge))
    } else assert.equal(covered,undefined)
  }
  function draw(time) {
    hudson.userData.skyTime = time
    eye.updateMatrixWorld()
    cache.prepare(renderer,hudson,eye,size,rect)
  }
  assert.throws(()=>draw(0),/interrupted/)
  assert.ok(pier.visible && mask.visible && !target)
  assert.deepEqual(mask.geometry.drawRange,full)
  fail = false
  draw(.01)
  hudson.userData.startingAtDesk = false
  draw(.50)
  hudson.userData.seatedWindow = false
  draw(.52)
  assert.ok(pier.visible && mask.visible && !target)
  assert.deepEqual(mask.geometry.drawRange,full)
  cache.dispose()
})

test('every omitted shoreline box stays behind the desktop or sill over a full chair swivel',()=>{
  const center = new T.Vector3(deskChair.x,1.229,deskChair.z)
  const box = new T.Box3(), size = new T.Vector3(16,8,20)
  const point = new T.Vector3()
  let hidden=0, exposed=0
  for (const y of [1.22,1.229,1.295,1.30]) {
    center.y=y
    for (let x=-230;x<=230;x+=10) for (let z=-340;z<=-60;z+=20) {
      box.setFromCenterAndSize(point.set(x,-115,z),size)
      if (!behindSeatedDesk(center,box)) { exposed++; continue }
      hidden++
      for (let i=0;i<8;i++) {
        const dx=(i&1 ? box.min.x : box.max.x)-center.x
        const dy=(i&2 ? box.min.y : box.max.y)-center.y
        const dz=(i&4 ? box.min.z : box.max.z)-center.z
        const t=(.76-y)/dy
        for (let angle=0;angle<2*Math.PI;angle+=.15) {
          const sx=center.x+seatedEyeOffset*Math.sin(angle)
          const sz=center.z+seatedEyeOffset*Math.cos(angle)
          if (y-dy*sz/dz<.13) continue
          assert.ok(Math.abs(sx+t*dx)<1.04 && sz+t*dz>.19 && sz+t*dz<1.01)
        }
      }
    }
  }
  assert.ok(hidden && exposed)
})

test('phone startup covers the first swipe, returns to the sharp crop and spaces heavy tiles',()=>{
  for (const tier of [0,1]) {
    const {hudson,camera,trace,draw,pass} = fixture()
    Object.assign(hudson.userData, {tier, seatedWindow:true, startingAtDesk:true, constrained:tier===1})
    camera.position.set(.015,1.295,1.26)
    draw(0)
    const wide = trace.image
    assert.equal(wide.width,768)
    hudson.userData.startingAtDesk = false
    camera.rotation.y = .08
    draw(.033)
    assert.equal(trace.captures,1)
    assert.equal(trace.image,wide)
    draw(.85)
    assert.notEqual(trace.image,wide)
    assert.equal(trace.captures,2)
    camera.rotation.y = .35
    draw(1)
    assert.equal(trace.image,wide)
    assert.equal(trace.captures,3)
    draw(1.033)
    assert.equal(trace.captures,3)
    draw(1.066)
    assert.equal(trace.captures,4)
    assert.equal(trace.rooms,6)
    pass.dispose()
  }
})

test('interrupted panoramic capture restores renderer state and retries',()=>{
  const { hudson,camera,trace,draw,mask,tower,renderer,pass } = fixture()
  hudson.userData.tier = 0
  hudson.userData.atDesk = hudson.userData.seatedWindow = true
  camera.position.set(.015,1.295,1.26)
  draw(0)
  camera.rotation.y = .4
  trace.fail = true
  assert.throws(()=>draw(1/30),/capture failed/)
  assert.ok(mask.visible && !tower.visible && !trace.target && !trace.clipped && renderer.shadowMap.needsUpdate)
  trace.fail = false
  draw(2/30)
  assert.equal(trace.image.width,768)
  assert.equal(trace.rooms,2)
  pass.dispose()
})

test('compact panorama keeps its allocation through moderate scale oscillation and restores full pressure size',()=>{
  const { hudson,camera,trace,draw,pass }=fixture()
  hudson.userData.tier=1
  hudson.userData.atDesk=hudson.userData.constrained=hudson.userData.seatedWindow=true
  camera.position.set(.015,1.295,1.26)
  function pose(yaw,time,width,height) {
    trace.width=width; trace.height=height
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    camera.rotation.set(0,yaw,0,'YXZ')
    camera.position.set(.015-.195*Math.sin(yaw),1.295,1.455-.195*Math.cos(yaw))
    draw(time)
  }
  pose(0,0,226,490)
  pose(.4,.033,226,490)
  const compact=trace.image
  assert.equal(compact.width,512)
  assert.equal(compact.height,160)
  const count=trace.captures
  pose(-.4,.066,280,580)
  assert.equal(trace.image,compact)
  assert.equal(trace.image.width,512)
  assert.equal(trace.captures,count)
  pose(.4,.099,320,600)
  assert.equal(trace.image.width,768)
  assert.equal(trace.image.height,240)
  pose(-.4,.132,280,580)
  assert.equal(trace.image.width,768)
  pose(.4,.165,226,490)
  assert.equal(trace.image.width,512)
  pass.dispose()
})
