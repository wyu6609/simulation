import { test, expect } from '@playwright/test'
import { wakeDesk } from './wakeDesk.js'

test.use({ viewport:{ width:390, height:844 }, hasTouch:true, isMobile:true, reducedMotion:'reduce' })

test('a browser with WebGL 2 but no usable context gets graphics guidance', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('simulation:intro:v1','seen')
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type,...args) {
      return type==='webgl2' ? null : get.call(this,type,...args)
    }
  })
  await page.goto(baseURL)
  await expect(page.locator('#loadingStage')).toContainText('WebGL 2 could not start')
  await expect(page.getByRole('progressbar')).toBeHidden()
})

test('unrelated startup errors report the failed stage without blaming WebGL', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('simulation:intro:v1','seen')
    const match = window.matchMedia.bind(window)
    window.matchMedia = query => {
      if (query==='(any-pointer: coarse)') throw Error('Simulated device detection failure')
      return match(query)
    }
  })
  await page.goto(baseURL)
  await expect(page.locator('#loadingStage')).toContainText('Stopped at “Starting the apartment”')
  await expect(page.getByRole('progressbar')).toBeHidden()
})

test('phone recovers WebGL in B1 and at the desk without losing the active room or quality', async ({ page, baseURL }) => {
  const errors = []
  page.on('pageerror',error => errors.push(error.message))
  page.on('console',message => {
    if (message.type()==='error') errors.push(message.text())
  })
  await page.route('https://api.open-meteo.com/**',route =>
    route.fulfill({ json:{ current:{ weather_code:0, temperature_2m:58, cloud_cover:22 } } }))
  await page.route('https://www.yuwilliam.com/**',route =>
    route.fulfill({ contentType:'text/html', body:'<!doctype html><title>Portfolio</title>' }))
  const url = new URL(baseURL)
  url.searchParams.set('view','garage')
  url.searchParams.set('quality','ultra-low')
  url.searchParams.set('debug','performance')
  await page.goto(url.href,{ waitUntil:'domcontentloaded' })

  const ready = { timeout:25_000 }
  const view = page.locator('#view')
  const stats = page.locator('#performance')
  for (const floor of ['B1','Floor 38']) {
    await expect(page.locator('#floor')).toHaveText(floor,ready)
    await expect(stats).toContainText('Tier 0 · ultra-low · Manual',ready)
    const extension = await view.evaluateHandle(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context'))
    test.skip(!await extension.evaluate(ext => !!ext),'This browser cannot simulate context loss')
    await extension.evaluate(ext => ext.loseContext())
    await expect(page.locator('#loadingStage')).toHaveText('Restoring graphics')
    await expect(stats).toHaveCount(0)
    await extension.evaluate(ext => ext.restoreContext())
    await extension.dispose()
    await expect(page.locator('#loading')).toBeHidden(ready)
    await expect(stats).toContainText('Tier 0 · ultra-low · Manual',ready)
    await expect(stats).toContainText(/\b[1-9]\d* draws/)
    await expect(page.locator('#floor')).toHaveText(floor)
    expect(await view.evaluate(canvas => canvas.getContext('webgl2').getError())).toBe(0)
    if (floor==='B1') await page.keyboard.press('g')
  }
  await wakeDesk(page,ready)
  expect(errors).toEqual([])
})
