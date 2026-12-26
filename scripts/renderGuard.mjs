// 390 x 844 portrait, fixed noon and weather. Guard submissions and memory
// instead of imposing a machine-dependent software-rasterizer FPS floor.
import assert from 'node:assert/strict'

// Rounded headroom over the peak of each fixed view. Keep these ceilings
// independent of the candidate build so regressions cannot move the goal.
const apartment = {
  desk:[62,62_000], kitchen:[21,9_500], fridge:[17,5_300],
  open:[24,49_000], vanity:[108,135_000], cabinet:[50,47_000],
}
const limits = {
  // [maximum calls, maximum triangles], including effects and reflections.
  medium: {
    ...apartment, skyline:[60,48_000], belly:[53,156_000],
    bay:[180,760_000], nose:[210,900_000], side:[220,1_150_000],
  },
  low: {
    ...apartment, desk:[50,50_000], deskLandscape:[65,110_000],
    skyline:[60,48_000], belly:[53,156_000],
    bay:[160,380_000], nose:[210,500_000], side:[220,720_000],
    garagePan:[220,720_000],
  },
  'ultra-low': {
    ...apartment, desk:[50,40_000], deskLandscape:[60,68_000],
    skyline:[55,39_000], belly:[50,130_000],
    bay:[130,330_000], nose:[200,500_000], side:[210,720_000],
    garagePan:[220,720_000],
  },
}

function check(quality,name,row) {
  const [calls,triangles] = limits[quality][name]
  console.log(JSON.stringify({quality,name,...row}))
  assert.ok(row.calls>0 && row.calls<=calls, name+' draw call budget '+calls)
  assert.ok(row.triangles>0 && row.triangles<=triangles, name+' triangle budget '+triangles)
}

export async function inspectApartment(page,quality,initial) {
  const {boot,tier} = await page.evaluate(()=>({
    boot:window.measure.boot, tier:window.measure.scene.userData.tier,
  }))
  // Report load latency for diagnosis. Only cap deterministic work because
  // shared runners and software WebGL vary in how long that work takes.
  check(quality,'desk',{...initial,boot})
  assert.ok(boot.textures<=45 && boot.geometries<=100,'Unexpected resources on initial load')
  assert.equal(tier,quality==='medium' ? 2 : quality==='low' ? 1 : 0,'Graphics preset was overridden')
  await page.waitForFunction(()=>window.pendingIdle===0)
  if (tier<=1) {
    const size = page.viewportSize()
    async function rotate(viewport) {
      await page.setViewportSize(viewport)
      // CSS can resize before ResizeObserver and the next buffer allocation.
      await page.waitForFunction(({width,height})=>{
        const {renderer,step} = window.measure
        step(1000/60)
        const canvas=renderer.domElement
        return canvas.clientWidth===width && (canvas.width>canvas.height)===(width>height)
      },viewport)
    }
    await rotate({width:size.height,height:size.width})
    const landscape = await page.evaluate(()=>{
      const {step,renderer} = window.measure
      let calls=0,triangles=0
      // Span a complete 4 Hz waterfront refresh, not just the cheap blits.
      for (let i=0;i<10;i++) {
        step(1000/30)
        calls=Math.max(calls,renderer.info.render.calls)
        triangles=Math.max(triangles,renderer.info.render.triangles)
      }
      return {calls,triangles}
    })
    check(quality,'deskLandscape',landscape)
    await rotate(size)
  }
  await page.keyboard.press('f')
  await page.keyboard.down('w')
  const distance = await page.evaluate(()=>{
    const {step,game} = window.measure
    const before = game.state.distance
    for (let n=0;n<4;n++) step(1000/60)
    return game.state.distance-before
  })
  await page.keyboard.up('w')
  assert.ok(distance>0,'No movement after standing')
  const views = await page.evaluate(()=>{
    const {scene, outside, game, step, fridge, renderer} = window.measure
    const {player} = game.state
    const samples = {}
    const render = renderer.render
    let rivers = 0, mirrors = 0
    renderer.render = function (world, camera) {
      if (world===outside) rivers++
      if (world===scene && camera.layers.isEnabled(1)) mirrors++
      return render.call(this,world,camera)
    }
    function visit(name,x,z,yaw,pitch) {
      Object.assign(player,{x,z,yaw,pitch})
      rivers = mirrors = 0
      let calls = 0, triangles = 0
      for (let n=0;n<4;n++) {
        step(1000/60)
        const row = renderer.info.render
        if (!row.calls) throw Error(name+' missing draw')
        calls = Math.max(calls,row.calls)
        triangles = Math.max(triangles,row.triangles)
      }
      samples[name]={calls,triangles,rivers,mirrors,programs:renderer.info.programs.length}
    }
    try {
      if (!game.state.walking) throw Error('Did not stand at the desk')
      visit('kitchen',-1.4,4.35,Math.PI-.32,-.19)
      const approach = [-2.824,5.59,Math.PI,-.15]
      visit('fridge',...approach)
      if (!fridge.toggle(player)) throw Error('Fridge unreachable')
      visit('open',...approach)
      if (!fridge.open || !fridge.progress) throw Error('Fridge failed to open')
      visit('skyline',-1.54,.52,.25,-.66)
      if (fridge.open || fridge.progress) throw Error('Fridge failed to close on departure')
      visit('vanity',6.12,5.87,-Math.PI/2,0)
      visit('cabinet',6.34,6.13,-.66,-.02)
      return samples
    } finally {
      renderer.render = render
    }
  })
  for (const [name,row] of Object.entries(views)) check(quality,name,row)
  assert.ok(views.skyline.rivers>0 && views.skyline.rivers<4,'Waterfront cache inactive')
  assert.ok(views.vanity.mirrors && views.cabinet.mirrors,'Missing bathroom reflection')
  if (tier===0) {
    // Count idle links too. An extra linear variant for every reflected
    // material can hide from per-frame counters during a slow walk.
    assert.ok(views.cabinet.programs<=80,'Safe Mode apartment shader budget exceeded')
  }
  assert.equal(views.fridge.rivers+views.open.rivers+views.vanity.rivers,0,'Hidden landscape rendered')

  // Use real key bindings and let the lift finish, then face a clear landing.
  for (const key of ['e','f','r']) await page.keyboard.press(key)
  await page.evaluate(()=>window.measure.step(1000/60))
  await page.keyboard.press('f')
  const belly = await page.evaluate(()=>{
    const {game,step,renderer} = window.measure
    const {player,carry} = game.state
    for (let n=0;n<7;n++) step(80)
    if (carry.cat?.name!=='Ninja' || carry.weight!==1) throw Error('Missing belly pose')
    const {calls,triangles} = renderer.info.render
    player.yaw = -1.85
    step(1000/60)
    if (!carry.canPlace) throw Error('Cannot release Ninja')
    return {calls,triangles}
  })
  check(quality,'belly',belly)
  await page.keyboard.press('f')
  await page.evaluate(()=>{
    for (let n=0;n<14;n++) window.measure.step(80)
    if (window.measure.game.state.carry.cat) throw Error('Ninja still held')
  })
  await page.keyboard.press('e')
}

export async function inspectPearl(page,quality,bay) {
  check(quality,'bay',bay)
  const rows = await page.evaluate(()=>{
    const {game,step,renderer} = window.measure
    return [[0,.95,0,-.39],[-1.94,-1.42,-1.57,-.3]].map(([x,z,yaw,pitch])=>{
      Object.assign(game.state.player,{x,z,yaw,pitch})
      step(1000/60)
      const {calls,triangles} = renderer.info.render
      return {calls,triangles}
    })
  })
  check(quality,'nose',rows[0])
  check(quality,'side',rows[1])
  if (quality==='medium') return
  const size=page.viewportSize()
  async function pan(orientation) {
    const row=await page.evaluate(()=>{
      const {game,renderer,step}=window.measure
      const player=game.state.player
      const previous={...player}
      let calls=0,triangles=0,frames=0
      try {
        Object.assign(player,{x:-1.94,z:-1.42,pitch:-.3})
        for(let i=0;i<36;i++) {
          player.yaw=-1.57+.85*Math.sin(i*2*Math.PI*3/36)
          step(1000/30)
          const render=renderer.info.render
          if(!render.calls) throw Error('Garage pan lost a frame')
          calls=Math.max(calls,render.calls)
          triangles=Math.max(triangles,render.triangles)
          frames++
        }
        return {calls,triangles,frames}
      } finally {Object.assign(player,previous)}
    })
    check(quality,'garagePan',{...row,orientation})
    assert.equal(row.frames,36)
  }
  await pan('portrait')
  await page.setViewportSize({width:size.height,height:size.width})
  await page.waitForFunction(()=>{
    window.measure.step(1000/60)
    const canvas=window.measure.renderer.domElement
    return canvas.width>canvas.height
  })
  await pan('landscape')
  await page.setViewportSize(size)
  await page.waitForFunction(()=>{
    window.measure.step(1000/60)
    const canvas=window.measure.renderer.domElement
    return canvas.width<canvas.height
  })
}

// Run after the fixed route and garage lifetime checks. Advancing the
// simulation by several seconds before the belly pose changes cat locations.
export async function inspectDeskSwipes(page,quality) {
  if (quality!=='ultra-low' && quality!=='low') return
  const size = page.viewportSize()
  async function rotate(viewport) {
    await page.setViewportSize(viewport)
    await page.waitForFunction(({width,height})=>{
      const {renderer,step} = window.measure
      step(1000/60)
      const canvas=renderer.domElement
      return canvas.clientWidth===width && (canvas.width>canvas.height)===(width>height)
    },viewport)
  }
  async function deskSwipes(orientation) {
    const result = await page.evaluate(()=>{
      const { game, step, outside, scene, renderer } = window.measure
      const player = game.state.player
      const yaw = player.yaw, pitch = player.pitch
      const render = renderer.render
      let captures=0, rooms=0, captureTriangles=0
      renderer.render = function(world,eye) {
        const before = renderer.info.render.triangles
        const result = render.call(this,world,eye)
        if (world===outside) {
          captures++
          captureTriangles+=renderer.info.render.triangles-before
        }
        if (world===scene && !eye.layers.isEnabled(1)) rooms++
        return result
      }
      try {
        for (let i=-16;i<48;i++) {
          if (i===0) captures=rooms=captureTriangles=0
          player.yaw=yaw+.85*Math.sin(i*2*Math.PI*3/48)
          step(1000/30)
        }
        return {captures,rooms,captureTriangles,textures:renderer.info.memory.textures}
      } finally {
        renderer.render=render
        player.yaw=yaw
        player.pitch=pitch
        for (let i=0;i<15;i++) step(1000/30)
      }
    })
    console.log(JSON.stringify({quality,name:'deskSwipes-'+orientation,...result}))
    assert.ok(result.captures>0 && result.captures<=(quality==='low'?14:10),'Fast desk turns repeatedly redrew the waterfront')
    assert.equal(result.rooms,48,'A desk turn lost its live room draw')
    return result
  }
  const first = await deskSwipes('portrait')
  const repeated = await deskSwipes('portrait-repeat')
  assert.ok(repeated.textures<=first.textures,'Repeated desk swipes retained extra textures')
  await rotate({width:size.height,height:size.width})
  await deskSwipes('landscape')
  await rotate(size)
}

export function checkReturn(warm,back) {
  for (const key of ['geometries','textures','programs']) {
    assert.ok(back[key]<=warm[key], 'Retained '+key+' grew from '+warm[key]+' to '+back[key]+' after a B1 round trip')
  }
}
