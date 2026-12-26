// Dev only. Compare new GPU allocations and shader links on identical routes.
// Submission time includes driver stalls. It is not display or GPU time.
export async function firstVisit(page, device, basement, throttle) {
  const cdp = await page.context().newCDPSession(page)
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', {rate:throttle})
  // The direct B1 route completes its first draw under the loading screen.
  // Run that draw before the approach and keep it out of the interaction cost.
  const entry = await page.evaluate(garage => {
    if (garage) window.measure.step(1000/60)
    const {renderer} = window.measure
    return {readyMs: Math.round(performance.now()), programs: renderer.info.programs.length}
  }, basement)
  console.log(JSON.stringify({device, ...entry}))
  await page.waitForTimeout(1100)
  const requests = []
  const record = request => requests.push(new URL(request.url()).pathname)
  page.on('request', record)
  if (!basement) await page.keyboard.press('f')
  const rows = await page.evaluate(async garage => {
    const {renderer, game, step} = window.measure
    const gl = renderer.getContext()
    const methods = ['bufferData','linkProgram','texStorage2D','texImage2D','createFramebuffer']
    const original = new Map()
    const records = []
    let current
    for (const method of methods) {
      const fn = gl[method]
      original.set(method, fn)
      gl[method] = function(target, data) {
        if (current) {
          current[method]++
          if (method === 'bufferData') current.bytes += typeof data === 'number' ? data : data.byteLength
        }
        return fn.apply(this, arguments)
      }
    }
    const route = garage ? [
      ['aisle', -2.65, 6.6, -.299, -.103],
      ['approach', -.65, 3.1, -.15, -.18],
      ['nose', 0, .95, 0, -.39],
      ['side', -1.94, -1.42, -1.57, -.3],
      ['wing', -1.7, -2.8, -2.8, -.15],
      ['liftgate', 0, -6.7, Math.PI, -.24],
    ] : [
      ['lounge', .76, 2.02, 2.12, -.26],
      ['kitchen', -1.4, 4.35, Math.PI-.32, -.19],
      ['fridge', -2.824, 5.59, Math.PI, -.15],
      ['window', -1.48, .74, .2, -.18],
      ['bedroom', 4.25, 2.9, -1.14, -.16],
      ['vanity', 6.12, 5.87, -Math.PI/2, 0],
    ]
    try {
      for (let lap=1; lap<=2; lap++) for (const [name,x,z,yaw,pitch] of route) {
        const row = {lap, name, bytes:0, peakMs:0}
        for (const method of methods) row[method] = 0
        for (let i=0; i<5; i++) {
          await new Promise(requestAnimationFrame)
          Object.assign(game.state.player, {x,z,yaw,pitch,y:1.62})
          current = row
          const start = performance.now()
          step(1000/30)
          row.peakMs = Math.max(row.peakMs, Math.round((performance.now()-start)*10)/10)
          current = null
        }
        records.push(row)
      }
    } finally {
      for (const [name, fn] of original) gl[name] = fn
    }
    return records
  }, basement)
  page.off('request', record)
  for (const row of rows) console.log(JSON.stringify({device, ...row}))
  console.log(JSON.stringify({device, requests}))
}
