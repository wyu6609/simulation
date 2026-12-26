import { test, expect } from '@playwright/test'

test.use({viewport:{width:360,height:740},deviceScaleFactor:2,hasTouch:true,isMobile:true,reducedMotion:'reduce'})

async function fixture(page) {
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{ if (msg.type()==='error') errors.push(msg.text()) })
  await page.route('https://api.open-meteo.com/**',route=>route.fulfill({
    json:{current:{weather_code:0,temperature_2m:60,cloud_cover:15}},
  }))
  await page.route('https://www.yuwilliam.com/**',route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>',
  }))
  return errors
}

const ready={timeout:45_000}
test('older mobile without optional graphics APIs can load, rotate and walk in Auto',async({page,baseURL})=>{
  const errors=await fixture(page)
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'deviceMemory',{value:2})
    Object.defineProperty(navigator,'hardwareConcurrency',{value:4})
    window.ResizeObserver=undefined
    window.DecompressionStream=undefined
    window.Worker=undefined
    const get=WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension=function(name) {
      if (name==='EXT_disjoint_timer_query_webgl2') throw Error('Unsupported driver timer')
      if (/compressed_texture|texture_compression|color_buffer_float|color_buffer_half_float/i.test(name)) return null
      return get.call(this,name)
    }
  })
  const url=new URL(baseURL)
  url.searchParams.set('debug','performance')
  await page.goto(url.href,{waitUntil:'domcontentloaded'})
  const view=page.locator('#view')
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#performance')).toContainText('Tier 0 · ultra-low · Auto',ready)
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
  await page.setViewportSize({width:740,height:360})
  await expect.poll(()=>view.evaluate(c=>c.width/c.height),ready).toBeGreaterThan(2)
  await page.locator('#pose').tap()
  await expect(page.locator('#joy')).toBeVisible(ready)
  await page.setViewportSize({width:360,height:740})
  await expect.poll(()=>view.evaluate(c=>c.width/c.height),ready).toBeLessThan(.5)
  await page.keyboard.press('e')
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
  expect(await view.evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})

test('a stalled texture worker times out, terminates and opens the locally generated room',async({page,baseURL})=>{
  const errors=await fixture(page)
  await page.addInitScript(()=>{
    window.DecompressionStream=undefined
    const RealWorker=Worker
    window.__decoder={created:0,terminated:0}
    window.Worker=class extends RealWorker {
      constructor(url,options) {
        super(url,options)
        this.stalled=String(url).startsWith('blob:')
        if (this.stalled) window.__decoder.created++
      }
      postMessage(...args) {
        if (!this.stalled) return super.postMessage(...args)
      }
      terminate() {
        if (this.stalled) window.__decoder.terminated++
        return super.terminate()
      }
    }
  })
  const url=new URL(baseURL)
  url.searchParams.set('quality','ultra-low')
  await page.goto(url.href,{waitUntil:'domcontentloaded'})
  await expect.poll(()=>page.evaluate(()=>window.__decoder.created),ready).toBe(1)
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
  expect(await page.evaluate(()=>window.__decoder.terminated)).toBe(1)
  expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})

test('repeated mobile context loss keeps Auto selected and restores with the emergency buffer',async({page,baseURL})=>{
  const errors=await fixture(page)
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'deviceMemory',{value:8})
    Object.defineProperty(navigator,'hardwareConcurrency',{value:8})
  })
  const url=new URL(baseURL)
  url.searchParams.set('quality','auto')
  url.searchParams.set('debug','performance')
  await page.goto(url.href,{waitUntil:'domcontentloaded'})
  const view=page.locator('#view')
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#performance')).toContainText('Auto',ready)
  for(let i=0;i<2;i++) {
    const ext=await view.evaluateHandle(c=>c.getContext('webgl2').getExtension('WEBGL_lose_context'))
    test.skip(!await ext.evaluate(e=>!!e),'This browser cannot simulate context loss')
    await ext.evaluate(e=>e.loseContext())
    await expect(page.locator('#loading')).toBeVisible(ready)
    await expect(page.locator('#loadingStage')).toHaveText('Restoring graphics',ready)
    await ext.evaluate(e=>e.restoreContext())
    await ext.dispose()
    await expect(page.locator('#loading')).toBeHidden(ready)
    await expect(page.locator('#performance')).toContainText('Auto',ready)
  }
  await expect(page.locator('#quality')).toHaveValue('auto')
  await expect(page.locator('#performance')).toContainText('Tier 0 · ultra-low · Auto',ready)
  await expect.poll(()=>view.evaluate(c=>c.width),ready).toBeLessThanOrEqual(Math.round(360*.87*.68)+1)
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
  expect(await view.evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})
