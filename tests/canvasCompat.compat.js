import {test,expect} from '@playwright/test'
const ready={timeout:90000}
test('WebGL2 without Canvas roundRect reaches apartment, desk and B1',async({page})=>{
  test.setTimeout(180000)
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  test.skip(!available,'This host cannot allocate WebGL2')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    Object.defineProperty(CanvasRenderingContext2D.prototype,'roundRect',{value:undefined,configurable:true})
  })
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.goto('./?quality=ultra-low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#monitor')).toHaveClass(/online/,ready)
  await expect(page.locator('#loading')).toBeHidden(ready)
  // Rotate the seated view and expose the secondary monitor texture.
  await page.mouse.move(65,225);await page.mouse.down();await page.mouse.move(145,225,{steps:8});await page.mouse.up()
  await page.setViewportSize({width:844,height:390})
  await expect.poll(()=>page.locator('#view').evaluate(c=>c.width/c.height),ready).toBeGreaterThan(2)
  await page.goto('./?quality=ultra-low&view=garage',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#floor')).toHaveText('B1',ready)
  await expect(page.locator('#loading')).toBeHidden(ready)
  await page.locator('#pose').click()
  await expect(page.locator('#floor')).toHaveText('Floor 38',ready)
  await expect(page.locator('#monitor')).toBeVisible(ready)
  expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})

test('missing image decode and font readiness APIs do not block the portfolio desk',async({page})=>{
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  test.skip(!available,'This host cannot allocate WebGL2')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    Object.defineProperty(HTMLImageElement.prototype,'decode',{value:undefined,configurable:true})
    Object.defineProperty(document,'fonts',{value:undefined,configurable:true})
  })
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.goto('./?quality=ultra-low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#monitor')).toHaveClass(/online/,ready)
  await expect(page.locator('#loading')).toBeHidden(ready)
  expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})
