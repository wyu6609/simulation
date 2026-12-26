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
  const deskOnly = phase12 && process.env.PROFILE_DESK_ONLY==='1'
  const site = process.env.PROFILE_SITE
  await page.waitForSelector('#monitor.online')
  if (site) {
    const frame = page.frameLocator('#desktopSite')
    await frame.locator('body').filter({hasText:/William Yu/i}).waitFor()
  }
  const info = { quality, throttle, phase12, site:site==='live'?'live':site?'replay':'blank' }
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height})
    await page.waitForFunction(w=>document.getElementById('view').clientWidth===w,width)
    await page.evaluate(()=>window.measure.step(1000/30))
    const sample = async (name,pan=0,pose=null,hide=false) => {
      const report = await page.evaluate(measure,{count,pan,pose,hide,cycles:phase12?3:1})
      console.log(JSON.stringify({...info,width,name,...report}))
    }
    await sample('desk')
    await sample('deskPan',phase12?.85:.32)
    // The same mounted iframe, camera route and WebGL workload. This
    // isolates display cost, not background JS in the nested document.
    if (!phase12) await sample('deskPanHidden',.32,null,true)
    if (deskOnly) continue
    await page.evaluate(()=>window.enterB1())
    await page.waitForFunction(()=>window.measure.basement.active)
    await sample('bay')
    await sample('bayPan',phase12?.85:.32)
    await sample('sidePan',phase12?.85:.32,[-1.94,-1.42,-1.57,-.3])
    await page.keyboard.press('e')
    await page.waitForFunction(()=>!window.measure.basement.active)
  }
}

// One fixed 30 Hz simulation step per browser frame keeps routes and
// resolution comparable. Measure actual wall time including missed frames.
async function measure({count,pan,pose,hide,cycles}) {
  const {renderer,game,step} = window.measure
  const monitor = document.getElementById('monitor')
  const {player} = game.state
  if (pose) [player.x,player.z,player.yaw,player.pitch]=pose
  const yaw = player.yaw
  if (hide) monitor.style.visibility='hidden'
  let calls=0,triangles=0,ms=0,slow=0
  const intervals=[], cpu=[]
  try {
    for (let i=-12;i<count;i++) {
      player.yaw=yaw+pan*Math.sin(i*2*Math.PI*cycles/count)
      const start=performance.now()
      step(1000/30)
      const elapsed=performance.now()-start
      const row=renderer.info.render
      if (!row.calls) throw Error('Empty frame')
      await new Promise(requestAnimationFrame)
      if (i<0) continue
      const interval=performance.now()-start
      intervals.push(interval)
      cpu.push(elapsed)
      calls+=row.calls
      triangles+=row.triangles
      ms+=interval
      if (interval>=50) slow++
    }
  } finally {
    player.yaw=yaw
    if (hide) monitor.style.removeProperty('visibility')
  }
  const round=v=>Math.round(v*100)/100
  const p95=a=>round(a.sort((a,b)=>a-b)[Math.ceil(count*.95)-1])
  return {count,ms:round(ms),fps:round(1000*count/ms),p95:p95(intervals),slow,
    cpu:round(cpu.reduce((a,b)=>a+b,0)/count),cpuP95:p95(cpu),
    calls:round(calls/count),triangles:Math.round(triangles/count),
    buffer:[renderer.domElement.width,renderer.domElement.height]}
}
