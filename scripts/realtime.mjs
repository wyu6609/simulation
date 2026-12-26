// Only injected by the development profiler. Leave the production RAF,
// clock, governor and input handlers in control of the entire walk.
export function instrumentWalk(code, gpu) {
  // Keep the same route usable against pre-panel revisions as well.
  const endFrame = code.includes('stats?.end(now, gpuTime, elapsed, paused)')
    ? 'stats?.end(now, gpuTime, elapsed, paused)' : 'stats?.end(now, gpuTime)'
  return code
    .replace('renderer.setAnimationLoop(draw)', `
      // Reuse the application's sampler, without drawing a debug panel.
      ${gpu ? 'stats ??= { begin(){}, end(){}, dispose(){} }' : ''}
      window.measure = { game, refrigerator, renderer, ready:performance.now() }
      renderer.info.autoReset = false
      renderer.setAnimationLoop(draw)`)
    .replace('stats?.begin()', `
      const cpuStart = performance.now()
      renderer.info.reset()
      stats?.begin()`)
    .replace(endFrame, `
      ${endFrame}
      const end = performance.now()
      window.measure?.onFrame?.(end,end-cpuStart,gpuMs,
        resolution.quality,budget.constrained,quality.tier)`)
}

// Use the actual on-screen joystick and keyboard-look handlers. Steer
// towards waypoints from the observed position, without ever writing a pose.
export async function walkPhone(page, throttle, revision) {
  const ready = await page.evaluate(() => window.measure.ready)
  await page.waitForTimeout(900)
  for (let lap=1; lap<=2; lap++) {
    if (lap===2) {
      await page.keyboard.press('g')
      await page.locator('#joy').waitFor({state:'hidden'})
    }
    await page.keyboard.press('f')
    await page.waitForFunction(()=>window.measure.game.state.walking && !window.measure.game.state.transition)
    const joy = page.locator('#joy')
    await joy.waitFor()
    await joy.evaluate(el=>el.addEventListener('pointerdown',e=>{
      window.measure.pointer = e.pointerId
    },{once:true}))
    const box = await joy.boundingBox()
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
    await page.mouse.down()
    try {
      const rows = await page.evaluate(runRoute)
      console.log(JSON.stringify({revision,throttle,lap,readyMs:Math.round(ready),...rows}))
    } finally {
      await page.mouse.up()
    }
  }
}

function runRoute() {
  const m = window.measure, joy = document.getElementById('joy')
  const rect = joy.getBoundingClientRect()
  const cx = rect.left+rect.width/2, cy = rect.top+rect.height/2, r = rect.width*.325
  if (m.pointer == null || !m.game.interacting) throw Error('Joystick not engaged')
  const player = m.game.state.player
  const path = [
    // name, x/z, yaw, pitch, optional dwell time
    ['kitchen',-1.91,3.58,2.82,-.16],
    ['fridge',-2.82,5.59,Math.PI,-.14],
    ['open',-2.82,5.59,Math.PI,-.14,600],
    ['leave',-1.95,3.42,6.08,-.18],
    ['window',-1.63,.55,6.53,-.65,350],
    ['island',-1.8,3.16,4.45,-.26],
    ['lounge',1.96,3.2,3.4,-.24],
    ['hall',2.53,5.90,4.62,-.14],
    ['vanity',6.41,5.91,4.71,-.03],
    ['pan',6.34,6.12,5.62,.02,300],
  ]
  let turn, tilt, lastX, lastY
  function key(code,down) {
    if (code) window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
  }
  function aim(before,delta,left,right) {
    const next = delta>.093 ? left : delta<-.093 ? right : null
    if (next!==before) { key(before,false); key(next,true) }
    return next
  }
  function steer(x,y) {
    if (x===lastX && y===lastY) return
    joy.dispatchEvent(new PointerEvent('pointermove',{
      pointerId:m.pointer, clientX:cx+r*x, clientY:cy+r*y, buttons:1, bubbles:true,
    }))
    lastX=x
    lastY=y
  }
  const samples = []
  let programs=m.renderer.info.programs.length
  let index=0, start, last, held, arrival
  return new Promise((resolve,reject)=>{
    function finish(err) {
      m.onFrame = null
      clearTimeout(timeout)
      key(turn,false)
      key(tilt,false)
      steer(0,0)
      if (err) return reject(err)
      const round = n=>Math.round(n*100)/100
      function summarize(frames) {
        const values = key=>frames.map(row=>row[key]).filter(Number.isFinite)
        const sum = key=>values(key).reduce((s,v)=>s+v,0)
        const p95 = key=>{
          const a = values(key).sort((a,b)=>a-b)
          return a.length ? round(a[Math.ceil(a.length*.95)-1]) : null
        }
        const n=frames.length, ms=sum('dt')
        return {n,ms:round(ms),fps:round(1000*n/ms),p95:p95('dt'),cpuP95:p95('cpu'),
          max:round(Math.max(...values('dt'))),programs:sum('programs'),maxPrograms:Math.max(...values('programs')),
          gpuP95:p95('gpu'),long:frames.filter(f=>f.dt>=50).length,
          calls:round(sum('calls')/n),triangles:Math.round(sum('triangles')/n),
          minScale:Math.min(...values('scale')),relief:sum('relief'),tier:frames.at(-1).tier}
      }
      resolve({total:summarize(samples),legs:Object.fromEntries(path.map(([name],i)=>
        [name,summarize(samples.filter(f=>f.i===i))]))})
    }
    const timeout=setTimeout(()=>finish(new Error('Walk timed out')),60000)
    m.onFrame=(now,cpu,gpu,scale,relief,tier)=>{
      const [name,x,z,yaw,pitch,dwell=0] = path[index]
      if (now-start>7000) return finish(new Error('Blocked at '+name+' '+JSON.stringify(player)))
      const active=m.renderer.info.programs.length
      if (last!=null) {
        const {calls,triangles}=m.renderer.info.render
        samples.push({i:index,dt:now-last,cpu,gpu,calls,triangles,scale,relief:+relief,tier,programs:active-programs})
      }
      programs=active
      last=now
      start ??= now
      const dx=x-player.x, dz=z-player.z, distance=Math.hypot(dx,dz)
      const angle=player.yaw
      turn=aim(turn,Math.atan2(Math.sin(yaw-angle),Math.cos(yaw-angle)),'ArrowLeft','ArrowRight')
      tilt=aim(tilt,pitch-player.pitch,'ArrowUp','ArrowDown')
      if (distance>.11) {
        const factor=Math.min(1,.16+distance*2.6)/distance
        steer((dx*Math.cos(angle)-dz*Math.sin(angle))*factor,(dx*Math.sin(angle)+dz*Math.cos(angle))*factor)
        return
      }
      steer(0,0)
      if (turn || tilt) return
      if (!held) {
        if (name==='open') {
          if (document.getElementById('rest').hidden) return finish(new Error('No fridge prompt'))
          key('KeyF',true); key('KeyF',false)
          if (!m.refrigerator.open) return finish(new Error('Fridge failed to open'))
        }
        held=true
        arrival=now
      }
      if (now-arrival<dwell) return
      if (name==='window' && m.refrigerator.open) return finish(new Error('Fridge failed to close'))
      held=false
      start=now
      if (++index===path.length) finish()
    }
  })
}
