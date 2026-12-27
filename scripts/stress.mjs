// Use an opt-in live site or replay its deployed assets on the same origin.
// Keep local paths confined to the supplied fixture, including symlinks.
import { realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

export async function portfolio(page,site) {
  if (site==='live') return
  const root = await realpath(site)
  await page.route('https://api.openweathermap.org/**',r => r.fulfill({
    headers:{'access-control-allow-origin':'*'},
    json:{main:{temp:60,feels_like:60},name:'New York',weather:[{main:'Clear',icon:'01d',description:'clear sky'}]},
  }))
  await page.route('https://www.yuwilliam.com/**',async route => {
    const {pathname} = new URL(route.request().url())
    const file = await realpath(resolve(root,pathname==='/'?'index.html':'.'+pathname)).catch(()=>null)
    if (!file?.startsWith(root+sep)) return route.fulfill({status:404,body:'Missing fixture'})
    return route.fulfill({path:file})
  })
}

export async function compare(page,quality,throttle) {
  const count = Number(process.env.PROFILE_FRAMES || 90)
  if (!Number.isInteger(count) || count<12) throw Error('Use PROFILE_FRAMES >= 12')
  const phase12 = process.env.PROFILE_PHASE12==='1'
  const adaptive = process.env.PROFILE_ADAPTIVE==='1'
  const rapid = phase12 || adaptive
  const deskOnly = rapid && process.env.PROFILE_DESK_ONLY==='1'
  const garageOnly = rapid && process.env.PROFILE_GARAGE_ONLY==='1'
  if (deskOnly && garageOnly) throw Error('Choose a single workload')
  const site = process.env.PROFILE_SITE
  const info = { quality, throttle, phase12, ...(adaptive ? {adaptive} : {}), site:site==='live'?'live':site?'replay':'blank' }
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height})
    await page.waitForFunction(w=>document.getElementById('view').clientWidth===w,width)
    await page.evaluate(()=>window.measure.step(1000/30))
    // The profiling hook owns the render loop. Draw once to project the
    // newly opened iframe before waiting for its live or replayed content.
    await page.locator('#view').press('Enter')
    await page.evaluate(()=>window.measure.step(1000/15))
    await page.waitForSelector('#monitor.online')
    if (site) {
      const frame = page.frameLocator('#desktopSite')
      await frame.locator('body').filter({hasText:/William Yu/i}).waitFor()
    }
    const sample = async (name,pan=0,pose=null,hide=false) => {
      const reading = name==='desk' || name==='deskHidden'
      const report = await page.evaluate(measure,{count,pan,pose,hide,reading,cycles:rapid?3:1,adaptive})
      console.log(JSON.stringify({...info,width,name,...report}))
    }
    if (!garageOnly) {
      await sample('desk')
      // Only the stationary, locked view can show the iframe. Compare it
      // with the same mounted page hidden, then reseat for free-look pans.
      if (!rapid) await sample('deskHidden',0,null,true)
      await page.locator('#view').press('f')
      await page.keyboard.press('g')
      await sample('deskPan',rapid?.85:.32)
      if (process.env.PROFILE_PAN_SHOTS) {
        // Capture stressed seated views after timing, never inside a sample.
        const yaw=await page.evaluate(()=>window.measure.game.state.player.yaw)
        try {
          for (const angle of [-.68,.68]) {
            await page.evaluate(({yaw,angle})=>{
              const {game,step}=window.measure
              window.measure.panning=true
              for(let i=0;i<12;i++) {
                game.state.player.yaw=yaw+angle*(i%2 ? -1 : 1)
                step(55)
              }
              game.state.player.yaw=yaw+angle
              step(55)
            },{yaw,angle})
            await page.screenshot({path:process.env.PROFILE_PAN_SHOTS+'-'+width+'-'+angle+'.png',scale:'css'})
          }
        } finally {
          await page.evaluate(yaw=>{
            window.measure.panning=false
            window.measure.game.state.player.yaw=yaw
            window.measure.step(1000/30)
          },yaw)
        }
      }
    }
    if (deskOnly) continue
    await page.evaluate(()=>window.enterB1())
    await page.waitForFunction(()=>window.measure.basement.active)
    await sample('bay')
    await sample('bayPan',rapid?.85:.32)
    await sample('sidePan',rapid?.85:.32,[-1.94,-1.42,-1.57,-.3])
    await page.keyboard.press('g')
    await page.waitForFunction(()=>!window.measure.basement.active)
  }
}

// Reader draws are capped at 15 Hz. Advance by one full reader interval
// per sample so skipped callbacks don't count as empty frames. Other routes
// use 30 Hz or the preceding wall interval in adaptive mode. FPS reports
// throughput of this controlled workload, not the live app's display rate.
export async function measure({count,pan,pose,hide,cycles,adaptive=false,reading=false}) {
  const {renderer,game,step} = window.measure
  const monitor = document.getElementById('monitor')
  const {player} = game.state
  if (pose) [player.x,player.z,player.yaw,player.pitch]=pose
  const yaw = player.yaw
  if (hide) monitor.style.visibility='hidden'
  let calls=0,triangles=0,ms=0,slow=0
  const intervals=[], cpu=[], pixels=[]
  let previousWall=1000/30, relief=0, scaleSum=0, firstBuffer
  const tiers=[0,0,0,0]
  if (adaptive) window.measure.panning=pan!==0
  try {
    for (let i=-12;i<count;i++) {
      player.yaw=yaw+pan*Math.sin(i*2*Math.PI*cycles/count)
      if (i===0 && window.cpuSplit) window.cpuSplit.data={}
      const start=performance.now()
      step(reading ? 1000/15 : adaptive ? previousWall : 1000/30)
      const elapsed=performance.now()-start
      const row=renderer.info.render
      const size=adaptive ? [renderer.domElement.width,renderer.domElement.height] : null
      if (!row.calls) throw Error('Empty frame')
      await new Promise(requestAnimationFrame)
      const interval=performance.now()-start
      previousWall=interval
      if (i<0) continue
      if (adaptive) {
        firstBuffer ??= size
        pixels.push(size[0]*size[1])
        scaleSum+=window.measure.scale
        tiers[window.measure.tier]++
        relief+=Number(window.measure.constrained)
      }
      intervals.push(interval)
      cpu.push(elapsed)
      calls+=row.calls
      triangles+=row.triangles
      ms+=interval
      if (interval>=50) slow++
    }
  } finally {
    window.measure.panning=false
    player.yaw=yaw
    if (hide) monitor.style.removeProperty('visibility')
  }
  const round=v=>Math.round(v*100)/100
  const p95=a=>round(a.sort((a,b)=>a-b)[Math.ceil(count*.95)-1])
  return {count,ms:round(ms),fps:round(1000*count/ms),p95:p95(intervals),slow,
    cpu:round(cpu.reduce((a,b)=>a+b,0)/count),cpuP95:p95(cpu),
    calls:round(calls/count),triangles:Math.round(triangles/count),
    buffer:[renderer.domElement.width,renderer.domElement.height],
    ...(window.cpuSplit ? {split:Object.fromEntries(Object.entries(window.cpuSplit.data).map(([k,v])=>[k,round(v/count)]))}:{}),
    ...(adaptive ? {firstBuffer,meanPixels:Math.round(pixels.reduce((a,b)=>a+b,0)/count),
      minPixels:Math.min(...pixels),maxPixels:Math.max(...pixels),meanScale:round(scaleSum/count),
      tierFrames:tiers,reliefFrames:relief} : {})}
}
