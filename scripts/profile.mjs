// A dev-only, deterministic render workload. No telemetry or instrumentation
// is included in the shipped app. Use the same Chromium build for both runs.
import { instrumentWalk, walkPhone } from './realtime.mjs'
import { cpuSplit } from './cpuSplit.mjs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { resolve } from 'node:path'
import { existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const stress = process.env.PROFILE_STRESS==='1'
const split = stress && process.env.PROFILE_CPU_SPLIT==='1'
// Fixed pixel buffer and a synthetic 55 ms governor signal isolate
// geometry/relief from dynamic-resolution changes in the Phase 12 A/B.
const phase12 = stress && process.env.PROFILE_PHASE12==='1'
const adaptive = stress && process.env.PROFILE_ADAPTIVE==='1'
if (phase12 && adaptive) throw Error('PROFILE_PHASE12 and PROFILE_ADAPTIVE are mutually exclusive')
const reloads = Number(process.env.PROFILE_RELOADS || 0)
const realtime = process.env.PROFILE_REALTIME==='1'
const walking = process.env.PROFILE_WALK==='1'
const firstUse = process.env.PROFILE_FIRST_USE==='1'
const guard = process.env.PROFILE_GUARD==='1'
const revisitRooms=process.env.PROFILE_REVISIT_ROOMS==='1'
if (revisitRooms && !guard) throw Error('PROFILE_REVISIT_ROOMS requires PROFILE_GUARD')
const trips = guard || process.env.PROFILE_TRIPS==='1'
const trackBuffers=process.env.PROFILE_GL_BUFFERS==='1'
if (trackBuffers && !trips) throw Error('PROFILE_GL_BUFFERS requires PROFILE_TRIPS or PROFILE_GUARD')
const entryTiming = process.env.PROFILE_ENTRY_TIME==='1'
const picking = process.env.PROFILE_PICKING==='1'
const compactTiming = process.env.PROFILE_COMPACT_TRIM==='1'
if (picking && !trips) throw Error('PROFILE_PICKING requires PROFILE_TRIPS or PROFILE_GUARD')
const lodCacheTiming = process.env.PROFILE_LOD_CACHE==='1'
if (lodCacheTiming && !entryTiming) throw Error('PROFILE_LOD_CACHE requires PROFILE_ENTRY_TIME')
if (entryTiming && !trips) throw Error('PROFILE_ENTRY_TIME requires PROFILE_TRIPS or PROFILE_GUARD')
const deviceFilter = process.env.PROFILE_DEVICE || (guard || realtime || stress ? 'phone' : '')
const quality = process.env.PROFILE_QUALITY || (guard ? 'medium' : stress ? 'ultra-low' : '')
if (compactTiming && (!trips || quality!=='ultra-low')) throw Error('PROFILE_COMPACT_TRIM requires Safe Mode and PROFILE_TRIPS or PROFILE_GUARD')
const zones = process.env.PROFILE_ZONES==='1'
if (zones && (!adaptive || quality!=='low')) throw Error('Zone profile requires adaptive Low stress')
const basement = process.env.PROFILE_GARAGE==='1'
const portrait = process.env.PROFILE_COMPANION === '1'
const newport = process.env.PROFILE_NEWPORT === '1'
const mirrors = process.env.PROFILE_MIRRORS === '1'
const b1Mirrors = basement && process.env.PROFILE_B1_MIRRORS === '1'
const hall = process.env.PROFILE_HALL === '1'
const gpu = process.env.PROFILE_GPU === '1'

// Supply a deterministic date and an optional WMO code so day, twilight,
// rain, snow and fog can be compared without changing live settings.
const clock = process.env.PROFILE_TIME || '2026-04-01T16:00:00Z'
const code = Number(process.env.PROFILE_WEATHER || 0)
const forecast = {
  weather_code: code, cloud_cover: code ? 98 : 15, temperature_2m: code === 75 ? 29 : 60,
  wind_speed_10m: code ? 9 : 0, wind_direction_10m: 20,
}

if (!Number.isInteger(reloads) || reloads < 0 || (reloads && (walking || trips || realtime || basement)))
  throw Error('Use PROFILE_RELOADS with a positive integer, starting in the apartment without other routes')
if (guard && (deviceFilter !== 'phone' || !['medium','low','ultra-low'].includes(quality) || walking || basement))
  throw Error('The render guard requires a phone starting in the apartment on Medium, Low or Safe Mode')
if (realtime && (deviceFilter!=='phone' || walking || trips || basement))
  throw Error('Use PROFILE_REALTIME alone on the phone starting in the apartment')
if (firstUse && (walking || realtime || trips || stress || reloads || adaptive))
  throw Error('Use PROFILE_FIRST_USE on its own, optionally with PROFILE_GARAGE')
if (stress && (deviceFilter!=='phone' || walking || trips || realtime || basement || reloads || gpu))
  throw Error('Use PROFILE_STRESS alone on the phone starting in the apartment')
const root = resolve(process.argv[2] || '.')
// A source archive or worktree can share the profiler's installed dependencies.
const modules = resolve(root, 'node_modules')
const installed = existsSync(resolve(modules,'three')) ? modules : fileURLToPath(new URL('../../',import.meta.resolve('three')))
const server = await createServer({
  root, logLevel: 'error',
  server: {
    host: '127.0.0.1', port: 4198, hmr: false, open: false,
    fs: { allow: [root, realpathSync(installed)] },
  },
  plugins: [{
    name: 'render-workload',
    transform(code, id) {
      if(compactTiming && id.endsWith('/src/garage/parkingDetail.js')) {
        const begin='function compactTrim(vehicle) {', end='return {display,dispose}'
        if (!code.includes(begin) || !code.includes(end)) throw Error('Missing distant trim timing markers')
        return code.replace(begin,begin+' const _compactStart=performance.now();')
          .replace(end,'window.measure.compactMs=performance.now()-_compactStart; '+end)
      }
      if (split && (id.endsWith('/src/main.js') || id.endsWith('/src/apartmentFrame.js'))) {
        code=cpuSplit(code,id)
        if (id.endsWith('/src/apartmentFrame.js')) return code
      }
      if (entryTiming && id.endsWith('/src/garage/level.js')) {
        if (process.env.PROFILE_ENTRY_STAGES==='1') {
          // Time synchronous preparation only, not the painted loading-stage
          // yields or the separately measured vehicle body and LOD work.
          const stages=[
            ['const room = buildGarage(scene)','const neighbors = buildNeighbors(scene)','shell'],
            ['const neighbors = buildNeighbors(scene)','scene.updateMatrixWorld(true)','neighbors'],
            ['scene.updateMatrixWorld(true)', "await stage('Preparing the RAV4', 62)",'freeze'],
            ['const vehicle = new THREE.Group()','const detail = parkingDetail(vehicle)','assembly'],
            ['const detail = parkingDetail(vehicle)','const renderLod = garageRenderLod(vehicle)','detail'],
            ['const sight = garageSight(vehicle,neighbors.parked)', "await stage('Lighting the garage', 85)",'sight'],
            ['const lighting = lightBay(scene,renderer,tier)','const roots = scene.children.slice()','lighting'],
          ]
          code=code.replace('const room = buildGarage(scene)','window.measure.entryStages={};let _stage44;const room = buildGarage(scene)')
          for (const [begin,end,label] of stages) {
            if(!code.includes(begin)||!code.includes(end))throw Error('Missing entry stage: '+label)
            code=code.replace(begin,'_stage44=performance.now();'+begin)
            code=code.replace(end,'window.measure.entryStages.'+label+'=performance.now()-_stage44;'+end)
          }
        }
        const marker='  const {body,updateDashboard} = makePearl(low)'
        if (!code.includes(marker)) throw Error('Missing body preparation marker')
        code=code.replace(marker,'  const bodyStart=performance.now();\n'+marker+';\n  window.measure.entryBodyMs=performance.now()-bodyStart')
        if (code.includes('const cache=await cacheRead')) {
          if(lodCacheTiming)code=code.replace('low && import.meta.env.PROD ?', 'low && true ?')
          code=code.replace('const cache=await cacheRead','const lodStart=performance.now(); const cache=await cacheRead')
          code=code.replace('if(cache?.save && validGarageLodRecord(entries))cache.save(entries)','if(cache?.save && validGarageLodRecord(entries))cache.save(entries); window.measure.entryLodMs=performance.now()-lodStart; window.measure.entryLodCache=renderLod.cacheHit')
        } else code=code.replace('if (low) renderLod.prepare()','if (low) { const lodStart=performance.now(); renderLod.prepare(); window.measure.entryLodMs=performance.now()-lodStart }')
      }
      if (b1Mirrors && id.endsWith('/src/garage/level.js')) return code.replace('const mirrors = createMirrors(body,scene,renderer)', 'const mirrors = createMirrors(body,scene,renderer); window.invalidateB1Mirrors = mirrors.invalidate')
      if (entryTiming && id.endsWith('/src/garage/level.js')) return code
      if ((trips || stress) && id.endsWith('/src/controls.js')) {
        return code.replace('async function enterGarage()', 'window.enterB1 = enterGarage; async function enterGarage()')
      }
      // The fixed-view profiler owns TIME_ELAPSED while it draws each pose.
      // WebGL forbids a second active timing query in the same context.
      if (gpu && !walking && !realtime && id.endsWith('/src/gpuTimer.js'))
        return 'export function timer() { return {start(){},stop(){},dispose(){}} }'
      if (!id.endsWith('/src/main.js')) return
      if (reloads) {
        // The profiler disables HMR. Use the production cache path, and
        // include any remaining wait for storage in the cat setup time.
        code = code.replace('import.meta.env.PROD ? readCatCache', 'true ? readCatCache')
          .replace('import.meta.env.PROD ? readCharacterCache', 'true ? readCharacterCache')
          .replace('  const characterCache =', '  const characterCache = window.characterCache =')
          .replace('  const pets = createCats(', '  const beforeCats = performance.now()\n  const pets = createCats(')
          .replace('  const companionGeometry =', `
            window.catSetup = {
              ms: +(performance.now() - beforeCats).toFixed(2),
              hit: typeof catCache !== 'undefined' && !!(await catCache)?.data,
            }
            const companionGeometry =`)
      }
      if (realtime) return instrumentWalk(code.replace('createCats(scene, Math.random,', 'createCats(scene, () => 0.35,'),gpu)
      if (adaptive) {
        const start=code.indexOf('  function draw(now)')
        const end=code.indexOf('  draw(performance.now())',start)
        if (start<0 || end<0) throw Error('Adaptive profiler could not instrument draw')
        code=code.slice(0,start)+code.slice(start,end).replaceAll('game.interacting','(game.interacting || window.measure?.panning)')+code.slice(end)
      }
      return code
        // Scene construction allocates UUIDs. Seed roaming independently
        // so adding a mesh cannot change which route Loki takes.
        .replace('createCats(scene, Math.random,', 'createCats(scene, () => 0.35,')
        .replace('resolution.enterRoom(+downstairs,quality.value)', phase12 ? 'resolution.enterRoom(+downstairs)' : 'resolution.enterRoom(+downstairs,quality.value)')
        .replace('if (resolution.enterRoom(+downstairs,quality.value))', phase12 ? 'if (resolution.enterRoom(+downstairs))' : 'if (resolution.enterRoom(+downstairs,quality.value))')
        .replace('budget.sample(elapsed,','budget.sample('+(phase12 ? '.055,' : 'elapsed,'))
        .replace('} else if (resolution.sample(elapsed,','} else if ('+(phase12 ? 'false && ' : '')+'resolution.sample(elapsed,')
        .replace('renderer.setAnimationLoop(draw)', `
        renderer.info.autoReset = false
        let now = performance.now()
        window.measure = {
          boot: {ms: Math.round(now), ...renderer.info.memory},
          panning: false, get scale() { return resolution.quality },
          get tier() { return quality.tier }, get constrained() { return budget.constrained },
          game, scene, renderer, fridge:refrigerator, basement: typeof garage === 'undefined' ? null : garage,
          effects: typeof effects === 'undefined' ? null : effects, Object3D: THREE.Object3D, Raycaster: THREE.Raycaster, Vector3: THREE.Vector3,
          outside: typeof outdoorScene === 'undefined' ? null : outdoorScene,
          step(ms) { renderer.info.reset(); ${walking || guard || stress || (trips && process.env.PROFILE_TRIP_TIME==='1') ? 'frames.wake(now);' : ''} draw(now += ms) }
        }
      `)
    },
  }],
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  channel: gpu && !process.env.CHROMIUM_PATH ? 'chrome' : undefined,
  args: gpu ? [] : ['--enable-unsafe-swiftshader'],
})
const views = basement ? {
  bay:null, nose:[0,.95,0,-.39], side:[-1.94,-1.42,-1.57,-.3], liftgate:[0,-6.7,Math.PI,-.24],
  column:[2.45,.79,.61,-.17], lobby:[-2.65,2,Math.PI,-.12],
  ...(b1Mirrors ? {driverWing:[-1.7,-2.8,-2.8,-.15],passengerWing:[1.7,-2.8,2.8,-.15]} : {}),
} : portrait ? {
  face: [-.9,5.37,0,-.26],
  side: [-1.9,5.05,-1.14,-.39],
  back: [-1.19,3.52,Math.PI+.4,-.46],
  rail: [-1.72,4.58,-1.44,-.82],
  wide: [1.8,3,2.02,-.22],
} : newport ? {
  desk: null,
  window: [-1.48, .74, .2, -.18],
  hammock: [1.66, 1.12, .42, -.09],
  residences: [-1.62, .55, .62, -.10],
  promenade: [-1.55, .52, .25, -.66],
  plaza: [1.85, .50, -.05, -.88],
} : hall ? {
  entrance: [3.65,10.75,0,-.14], corridor: [3.65,9.7,.35,-.16],
} : mirrors ? {
  vanity: [6.12, 5.87, -Math.PI / 2, 0],
  corner: [6.12, 5.87, -1.11, .26],
  basin: [6.31, 5.88, -1.61, -.47],
  cabinet: [6.34, 6.13, -.66, -.02],
  doorway: [4.33, 5.95, -1.88, -.1],
  faucet: [6.5, 5.92, -1.92, -.15],
} : {
  desk: null,
  lounge: [0.76, 2.02, 2.12, -0.26],
  kitchen: [-1.4, 4.35, Math.PI - 0.32, -0.19],
  refrigerator: [-2.824, 5.59, Math.PI, -0.15],
  window: [-1.48, 0.74, 0.2, -0.18],
  bedroom: [4.25, 2.9, -1.14, -0.16],
  vanity: [6.12, 5.87, -Math.PI / 2, 0],
}
try {
  for (const device of ['phone', 'desktop']) {
    if (deviceFilter && deviceFilter!==device) continue
    const phone = device === 'phone'
    const page = await browser.newPage({
      isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1,
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      reducedMotion: realtime ? 'no-preference' : 'reduce',
    })
    if(trackBuffers)await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype, states=new WeakMap()
      const bind=proto.bindBuffer,data=proto.bufferData,remove=proto.deleteBuffer
      function state(gl) {
        let s=states.get(gl)
        if(!s){s={bound:new Map(),sizes:new Map(),bytes:0,peak:0,deleted:0};states.set(gl,s)}
        return s
      }
      proto.bindBuffer=function(target,buffer) {
        const s=state(this)
        s.bound.set(target,buffer)
        return bind.apply(this,arguments)
      }
      proto.bufferData=function(target,src,usage,offset=0,length=0) {
        const result=data.apply(this,arguments)
        const s=state(this),buffer=target===this.ARRAY_BUFFER ? this.getParameter(this.ARRAY_BUFFER_BINDING) : target===this.ELEMENT_ARRAY_BUFFER ? this.getParameter(this.ELEMENT_ARRAY_BUFFER_BINDING) : s.bound.get(target)
        if(buffer) {
          const bytes=typeof src==='number' ? src : src ? length ? length*(src.BYTES_PER_ELEMENT??1) :src.byteLength-offset*(src.BYTES_PER_ELEMENT??1) :0
          s.bytes+=bytes-(s.sizes.get(buffer)??0)
          s.sizes.set(buffer,bytes);s.peak=Math.max(s.peak,s.bytes)
        }
        return result
      }
      proto.deleteBuffer=function(buffer) {
        const s=state(this),bytes=s.sizes.get(buffer)??0
        s.bytes-=bytes;s.deleted+=bytes;s.sizes.delete(buffer)
        return remove.apply(this,arguments)
      }
      window.glBufferReport=gl=>{
        const s=state(gl)
        return {bytes:s.bytes,peak:s.peak,count:s.sizes.size,deleted:s.deleted}
      }
    })
    if (split) await page.addInitScript(()=>{
      window.cpuSplit={data:{},add(k,ms){this.data[k]=(this.data[k]||0)+ms}}
    })
    const errors = []
    let downloads = 0
    const preloads = []
    let entered = false
    if (trips) page.on('request',r=>{
      const path = new URL(r.url()).pathname
      if (path.endsWith('/src/garage/level.js')) downloads++
      if (!entered && (path.includes('/src/garage/') || path.includes('/audio/pearl/'))) preloads.push(path)
    })
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.route('https://api.open-meteo.com/**', route => route.fulfill({
      json: { current: forecast },
    }))
    const stressTest = stress && await import('./stress.mjs')
    if (stress && process.env.PROFILE_SITE) await stressTest.portfolio(page,process.env.PROFILE_SITE)
    else await page.route('https://www.yuwilliam.com/**', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Profile</title>',
    }))
    // Preserve high-resolution performance.now() for CPU timings. A full
    // fake clock also intercepts RAF and timers during the live walk.
    if (realtime || walking || reloads || stress || firstUse) await page.addInitScript(now => { if (window===top) Date.now = () => now }, Date.parse(clock))
    else await page.clock.setFixedTime(new Date(clock))
    // Wait for deferred buffer uploads before testing the memory plateau.
    // Preserve Chromium's actual scheduling and the original idle deadline.
    if (guard) await page.addInitScript(()=>{
      const idle = window.requestIdleCallback.bind(window)
      window.pendingIdle = 0
      window.requestIdleCallback = (job,options)=>{
        window.pendingIdle++
        return idle(deadline=>{
          try { job(deadline) } finally { window.pendingIdle-- }
        },options)
      }
    })
    await page.addInitScript(current => {
      let seed = 83410
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
      localStorage.setItem('simulation:sound', 'off')
      localStorage.setItem('simulation:newport-weather:v1', JSON.stringify({ current, at: Date.now() }))
    }, forecast)
    const url = new URL(server.resolvedUrls.local[0])
    if (quality) url.searchParams.set('quality',quality)
    if (basement) url.searchParams.set('view','garage')
    const throttle = Number(process.env.PROFILE_CPU || 1)
    if (realtime || stress || entryTiming) {
      if (!Number.isFinite(throttle) || throttle < 1) throw Error('PROFILE_CPU must be at least 1')
      page.setDefaultTimeout(90000)
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle})
    }
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => window.measure, null, { timeout: realtime ? 90000 : 45000 })
    if (stress) {
      if (zones) {
        const {measureZones}=await import('./zoneProfile.mjs')
        await measureZones(page,quality,throttle)
      } else await stressTest.compare(page,quality,throttle)
      if (errors.length) throw Error(errors.join('\n'))
      await page.close()
      continue
    }
    if (reloads) {
      for (let visit=0; visit<=reloads; visit++) {
        if (visit) {
          await page.reload({waitUntil:'domcontentloaded'})
          await page.waitForFunction(() => window.measure, null, {timeout:45000})
        }
        const row = await page.evaluate(async () => ({
          readyMs:window.measure.boot.ms, cats:window.catSetup, characters:!!(await window.characterCache)?.data,
        }))
        console.log(JSON.stringify({device,visit,...row}))
      }
      if (errors.length) throw Error(errors.join('\n'))
      await page.close()
      continue
    }
    if (basement) await page.waitForFunction(()=>window.measure.basement.active)
    if (firstUse) {
      const { firstVisit } = await import('./firstUse.mjs')
      await firstVisit(page, device, basement, throttle)
      if (errors.length) throw Error(errors.join('\n'))
      await page.close()
      continue
    }
    // Exclude the independently timed iframe handoff from pixel comparisons.
    if (process.env.PROFILE_SHOTS) await page.addStyleTag({ content: '#monitor { visibility: hidden !important }' })
    if (realtime) {
      await walkPhone(page,throttle,process.argv[3])
      if (errors.length) throw Error(errors.join('\n'))
      await page.close()
      continue
    }
    if (walking) {
      const devtools = await page.context().newCDPSession(page)
      await devtools.send('Emulation.setCPUThrottlingRate',{ rate: throttle })
      await page.waitForTimeout(1100)
      await page.keyboard.press('f')
      const stats = await page.evaluate(async () => {
        const {renderer,game,step,scene,outside,fridge} = window.measure
        const {player} = game.state
        const render = renderer.render
        const frames = []
        let mirrors, landscape
        renderer.render = function (world,view) {
          if (world===scene && view.layers.isEnabled(1)) mirrors++
          if (world===outside) landscape++
          return render.call(renderer,world,view)
        }
        const legs = [
          ['kitchen', [ .76,2.02,1.63,-.26],[-1.89,3.82,2.8,-.11],84],
          ['fridge', [-1.89,3.82,2.8,-.11],[-2.824,5.59,Math.PI,-.15],58],
          ['open',[-2.824,5.59,Math.PI,-.15],[-2.824,5.59,Math.PI,-.15],15],
          ['leave', [-2.824,5.59,Math.PI,-.15],[-1.95,3.45,6.08,-.15],72],
          ['window',[-1.95,3.45,-.203,-.15],[-1.54,.52,.25,-.66],84],
          ['vanity',[3.6,5.97,-1.61,-.03],[6.45,5.89,-1.51,-.02],84],
          ['pan',[6.45,5.89,-1.51,-.02],[6.34,6.13,-.66,.02],36],
        ]
        // Include GPU stalls and missed refreshes in addition to CPU submission time.
        await new Promise(requestAnimationFrame)
        let last=performance.now()
        for (let run=0;run<2;run++) for (const [name,a,b,n] of legs) {
          const rows = []
          for (let i=0;i<n;i++) {
            const u=i/(n-1)
            player.x=a[0]+u*(b[0]-a[0])
            player.z=a[1]+u*(b[1]-a[1])
            player.yaw=a[2]+u*(b[2]-a[2])
            player.pitch=a[3]+u*(b[3]-a[3])
            if (name==='open' && !i && !fridge.toggle(player)) throw Error('Cabinet unreachable')
            mirrors = landscape = 0
            const programs=renderer.info.programs.length
            const start=performance.now()
            step(1000/60)
            const ms=performance.now()-start
            if (!renderer.info.render.calls) throw Error('Walk frame skipped')
            const row = {ms,mirrors,landscape,programs:renderer.info.programs.length-programs,
              calls:renderer.info.render.calls,tris:renderer.info.render.triangles}
            await new Promise(requestAnimationFrame)
            const end=performance.now(),elapsed=end-last
            last=end
            row.elapsed = elapsed
            rows.push(row)
          }
          const sorted = rows.map(r=>r.ms).sort((a,b)=>a-b)
          const sum = key=>rows.reduce((total,r)=>total+r[key],0)
          const wall = rows.map(r=>r.elapsed).sort((a,b)=>a-b)
          frames.push({run,name,n,cpu:sorted,wallP95:+wall[Math.ceil(n*.95)-1].toFixed(2),wall:sum('elapsed'),long:rows.filter(x=>x.elapsed>=50).length,
            missed:rows.filter(x=>x.elapsed>25).length,p95:+sorted[Math.ceil(n*.95)-1].toFixed(2),max:+sorted.at(-1).toFixed(2),
            over:sorted.filter(v=>v>16.67).length,programs:sum('programs'),
            mirrors:sum('mirrors'),landscape:sum('landscape'),calls:Math.round(sum('calls')/n),tris:Math.round(sum('tris')/n)})
        }
        return frames
      })
      for (const {cpu,...row} of stats) console.log(JSON.stringify({device,...row}))
      for (const run of [0,1]) {
        const legs=stats.filter(row=>row.run===run)
        const sum=k=>legs.reduce((a,r)=>a+r[k],0)
        // Legs have unequal lengths. Pool raw submission times before rounding.
        const cpu=legs.flatMap(leg=>leg.cpu).sort((a,b)=>a-b)
        const n=cpu.length
        const median=(cpu[Math.floor((n-1)/2)]+cpu[Math.floor(n/2)])/2
        console.log('FPSRUN '+JSON.stringify({rev:process.argv[3],mode:process.env.PROFILE_QUALITY,lap:run+1,
          frames:sum('n'),ms:Math.round(sum('wall')),fps:+(1000*sum('n')/sum('wall')).toFixed(1),
          cpuMean:+(cpu.reduce((a,b)=>a+b,0)/n).toFixed(2),cpuMedian:+median.toFixed(2),
          cpuP95:+cpu[Math.ceil(n*.95)-1].toFixed(2),
          above50:sum('long'),above25:sum('missed'),cpuOver:sum('over'),programs:sum('programs'),
          legs:legs.map(l=>Math.round(l.wall))}))
      }
      if (errors.length) throw Error(errors.join('\n'))
      await page.close()
      continue
    }
    if (trips) {
      await page.evaluate(()=>{
        const {renderer,basement,scene,outside} = window.measure
        const render = renderer.render
        renderer.render = function(world,camera) {
          if (basement.active && (world===scene || world===outside)) throw Error('Hidden apartment rendered')
          if (!basement.active && world.name==='B1') throw Error('Hidden garage rendered')
          return render.call(this,world,camera)
        }
      })
      const budget = guard && await import('./renderGuard.mjs')
      const count = Number(process.env.PROFILE_TRIP_COUNT ?? 3)
      if (!Number.isInteger(count) || count < 3) throw Error('PROFILE_TRIP_COUNT must be an integer >= 3')
      // Run the door handler and E return on the same live renderer. A fresh
      // page each time would conceal retained GPU resources.
      const sample = async name => {
        const data = await page.evaluate(({guard,timing}) => {
          const {renderer, basement, scene, step} = window.measure
          const times = [], gl = renderer.getContext()
          for (let frame=0;frame<(guard ? 1 : 5);frame++) {
            if (timing) gl.finish()
            const started=performance.now()
            step(1000/60)
            if (timing) { gl.finish(); times.push(performance.now()-started) }
          }
          if (guard) {
            const player = (basement.scene ?? scene).getObjectByName('Player')
            const shoes = basement.scene ? 'Air Max' : 'sock'
            for (const side of ['Left','Right']) {
              if (!player?.getObjectByName(side+' '+shoes)) throw Error('Missing '+side+' '+shoes)
            }
          }
          const {render, memory, programs} = renderer.info
          return { b1:!!basement.scene, ...memory, programs:programs.length,
            calls:render.calls, triangles:render.triangles,
            frameMs:timing ? times : undefined, glBuffers:window.glBufferReport?.(gl) }
        },{guard,timing:process.env.PROFILE_TRIP_TIME==='1'})
        data.downloads = downloads
        console.log(JSON.stringify({device,name,...data}))
        return data
      }
      const visitRooms=async label=>{
        await page.keyboard.press('f')
        const rooms=await page.evaluate(()=>{
          const {renderer,game,step}=window.measure,gl=renderer.getContext()
          if(!game.state.walking)throw Error('Cannot revisit apartment rooms')
          const poses=[['bedroom',4.25,2.9,-1.14,-.16],['vanity',6.12,5.87,-Math.PI/2,0],
            ['hallway',3.65,9.7,.35,-.16],['kitchen',-1.4,4.35,Math.PI-.32,-.19]]
          return poses.map(([name,x,z,yaw,pitch])=>{
            Object.assign(game.state.player,{x,z,yaw,pitch})
            const frameMs=[]
            for(let i=0;i<4;i++){
              gl.finish();const start=performance.now();step(1000/60);gl.finish();frameMs.push(performance.now()-start)
            }
            const {calls,triangles}=renderer.info.render
            if(!calls || gl.getError()!==gl.NO_ERROR)throw Error('Failed room redraw: '+name)
            return {name,calls,triangles,frameMs}
          })
        })
        for(const room of rooms)console.log(JSON.stringify({quality,...room,name:label+'-'+room.name}))
        await page.keyboard.press('g')
        await page.evaluate(()=>window.measure.step(1000/60))
      }
      const initial = await sample('initial')
      if (guard) await budget.inspectApartment(page, quality, initial)
      if(revisitRooms)await visitRooms('warm')
      if (preloads.length || initial.b1) throw Error('Garage was preloaded '+preloads.join(', '))
      entered = true
      let prior, warm
      for (let i=1;i<=count;i++) {
        if(compactTiming)await page.evaluate(()=>{window.measure.compactMs=undefined})
        if (entryTiming) {
          const timing=await page.evaluate(async()=>{
            window.measure.entryLodMs=undefined; window.measure.entryLodCache=false
            const start=performance.now()
            await window.enterB1()
            if (!window.measure.basement.active) throw Error('B1 entry failed')
            const entryMs=performance.now()-start,bodyMs=window.measure.entryBodyMs
            if (!Number.isFinite(bodyMs)) throw Error('Missing body preparation timing')
            return {entryMs,bodyMs,lodMs:window.measure.entryLodMs,lodCache:window.measure.entryLodCache,stages:window.measure.entryStages}
          })
          console.log(JSON.stringify({device,name:'garageEntry'+i,...timing,throttle}))
        } else await page.evaluate(()=>window.enterB1())
        await page.waitForFunction(()=>window.measure.basement.active)
        const bay = await sample('garage'+i)
        if (!bay.b1 || !bay.calls) throw Error('Empty garage')
        if(compactTiming) {
          const compactMs=await page.evaluate(()=>window.measure.compactMs)
          if (!Number.isFinite(compactMs)) throw Error('Missing Safe distant trim preparation timing')
          console.log(JSON.stringify({device,name:'compactTrim'+i,compactMs,throttle}))
        }
        if (picking && i===1) {
          const {profilePicking} = await import('./pickingProfile.mjs')
          console.log(JSON.stringify({device,name:'garagePicking',throttle,...await profilePicking(page)}))
        }
        if (guard && i===1) await budget.inspectPearl(page, quality, bay)
        await page.keyboard.press('g')
        await page.waitForFunction(()=>!window.measure.basement.active)
        const back = await sample('desk'+i)
        if (back.b1 || !back.calls || back.downloads !== 1) throw Error('Garage lifetime mismatch')
        if (guard) {
          if (i===2) warm = back
          if (i>2) budget.checkReturn(warm,back)
        } else if (prior && (back.geometries>prior.geometries || back.textures>prior.textures))
          throw Error('GPU resources accumulated across garage visits')
        prior = back
        if(revisitRooms && i===count)await visitRooms('revisit')
      }
      if (guard) await budget.inspectDeskSwipes(page,quality)
    }
    for (const [name, pose] of Object.entries(trips ? {} : views)) {
      if (name === (portrait ? 'face' : newport ? 'window' : hall ? 'entrance' : mirrors ? 'vanity' : 'lounge')) await page.keyboard.press('f')
      const report = await page.evaluate(async ({ pose, detail, gpu, mirrors, b1Mirrors }) => {
        const { game, renderer, scene, outside, step } = window.measure
        if (pose) {
          const [x, z, yaw, pitch] = pose
          Object.assign(game.state.player, { x, z, yaw, pitch, y: 1.62 })
        }
        for (let i = 0; i < 3; i++) step(1000 / 60)
        const draws = []
        const restore = []
        const record = o => {
          if (!o.geometry) return
          const previous = o.onBeforeRender
          restore.push(() => { o.onBeforeRender = previous })
          o.onBeforeRender = function (...args) {
            previous.apply(this, args)
            const g = o.geometry
            const tris = Math.min(g.drawRange.count, (g.index || g.attributes.position).count - g.drawRange.start) / 3 * (o.count ?? 1)
            if (o.isMesh) {
              const instances = g.isInstancedBufferGeometry ? g.instanceCount : 1
              draws.push([o.name || o.parent?.name || o.material.type, tris * instances])
            }
            o.onBeforeRender = previous
          }
        }
        if (detail) {
          window.measure.basement?.scene?.traverse(record)
          scene.traverse(record)
          outside?.traverse(record)
        }
        // Count work on the sampled frames only. Remove all instrumentation
        // before timing the GPU. Exclude the separate river capture camera.
        let matrices = 0
        if (detail) {
          const proto = window.measure.Object3D.prototype
          const update = proto.updateMatrix
          proto.updateMatrix = function () {
            matrices++
            return update.call(this)
          }
          restore.push(() => { proto.updateMatrix = update })
        }
        const reflected = { passes: 0, texels: 0, calls: 0, triangles: 0 }
        if (mirrors || b1Mirrors) {
          if (b1Mirrors) window.invalidateB1Mirrors()
          const render = renderer.render
          renderer.render = function (world, camera) {
            const target = this.getRenderTarget()
            if (world !== (b1Mirrors ? window.measure.basement.scene : scene) || !target) return render.call(this, world, camera)
            reflected.passes++
            reflected.texels += target.scissorTest
              ? target.scissor.z * target.scissor.w : target.width * target.height
            const { calls, triangles } = this.info.render
            render.call(this, world, camera)
            reflected.calls += this.info.render.calls - calls
            reflected.triangles += this.info.render.triangles - triangles
          }
          restore.push(() => { renderer.render = render })
        }
        const samples = []
        for (let i = 0; i < (mirrors || b1Mirrors ? 8 : 6); i++) {
          step(1000 / 60)
          const { calls, triangles } = renderer.info.render
          samples.push([calls, triangles])
        }
        for (const undo of restore) undo()
        // GPU timestamps cover all passes. Poll asynchronously so collecting
        // a result does not force a synchronous GPU readback for every frame.
        let gpuMs
        if (gpu) {
          const gl = renderer.getContext()
          const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
          if (!ext) throw Error('GPU timing extension unavailable')
          const queries = []
          gl.getParameter(ext.GPU_DISJOINT_EXT)
          for (let i = 0; i < 36; i++) {
            const q = gl.createQuery()
            gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
            step(1000 / 60)
            gl.endQuery(ext.TIME_ELAPSED_EXT)
            queries.push(q)
          }
          gl.flush()
          const start = performance.now()
          while (!gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE)) {
            if (performance.now() - start > 10000) throw Error('GPU query timeout')
            await new Promise(resolve => setTimeout(resolve, 10))
          }
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint timer, repeat the run')
          const timings = queries.map(q => {
            const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(q)
            return ms
          }).sort((a, b) => a - b)
          gpuMs = { median: timings[18], p90: timings[32] }
        }
        const mean = i => Math.round(samples.reduce((sum, s) => sum + s[i], 0) / samples.length)
        return {
          matrices: detail ? Math.round(matrices / samples.length) : undefined,
          reflected: mirrors || b1Mirrors ? reflected : undefined,
          calls: mean(0), triangles: mean(1), gpuMs,
          buffer: [renderer.domElement.width, renderer.domElement.height],
          top: detail ? draws.sort((a, b) => b[1] - a[1]).slice(0, 18) : undefined,
        }
      }, { pose, detail: !!process.env.PROFILE_DETAIL, gpu, mirrors, b1Mirrors })
      if (process.env.PROFILE_MEMORY) {
        report.storage = await page.evaluate(async () => {
          const {scene, outside, effects} = window.measure
          const {resources} = await import('/src/performance.js')
          const {geometry, textures} = resources([scene, outside, window.measure.basement?.scene].filter(Boolean))
          const post = effects?.bytes() || 0
          const mib = n => Number((n / 1048576).toFixed(2))
          return {geometry:mib(geometry), textures:mib(textures), post:mib(post), total:mib(geometry+textures+post)}
        })
      }
      console.log(JSON.stringify({ device, name, ...report }))
      if (process.env.PROFILE_SHOTS) await page.screenshot({ path: process.env.PROFILE_SHOTS + '-' + device + '-' + name + '.png', scale: 'css' })
    }
    if (errors.length) throw Error(errors.join('\n'))
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
