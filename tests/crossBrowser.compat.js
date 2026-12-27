import {test,expect} from '@playwright/test'
import { wakeDesk } from './wakeDesk.js'
const ready={timeout:90000}
test.beforeEach(async({page})=>{
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
})
test('graphics onboarding, locked portfolio camera, orientation, B1 and return',async({page})=>{
  test.setTimeout(180000)
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  test.skip(!available,'This browser host cannot allocate WebGL2; fallback cases are tested separately.')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('./',{waitUntil:'domcontentloaded'})
  const intro=page.getByRole('dialog',{name:'Welcome to Daydream Sim'})
  await expect(intro).toBeVisible()
  await intro.getByRole('button',{name:'Start in Safe Mode'}).click()
  await expect(page.locator('#controls')).toBeVisible(ready)
  await expect(page.locator('#quality')).toHaveValue('ultra-low')
  const monitor=page.locator('#monitor')
  await wakeDesk(page,ready)
  const projection=()=>monitor.evaluate(e=>e.style.transform)
  await expect.poll(projection,ready).not.toBe('')
  const initial=await projection()
  // Use portable pointer input rather than Chromium-only CDP commands.
  await page.keyboard.down('ArrowRight')
  await page.mouse.move(65,225)
  await page.mouse.down()
  await page.mouse.move(125,225,{steps:8})
  await page.mouse.up()
  await page.keyboard.up('ArrowRight')
  await expect(monitor).toBeVisible()
  expect(await projection()).toBe(initial)
  await page.setViewportSize({width:844,height:390})
  await expect.poll(()=>page.locator('#view').evaluate(c=>c.width/c.height),ready).toBeGreaterThan(2)
  await page.locator('#pose').click()
  await expect(page.locator('#pose')).not.toContainText('Stand up')
  await page.locator('#pose').click()
  await wakeDesk(page,ready)
  await page.goto('./?quality=low&view=garage',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#floor')).toHaveText('B1',ready)
  await expect(page.locator('#pose')).toHaveAccessibleName('Return to Apartment Desk',ready)
  await page.mouse.move(120,190)
  await page.mouse.down()
  await page.mouse.move(240,190,{steps:8})
  await page.mouse.up()
  await page.locator('#pose').click()
  await expect(page.locator('#floor')).toHaveText('Floor 38',ready)
  await expect(page.locator('#pose')).toContainText('Stand up',ready)
  expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
  expect(errors).toEqual([])
})
test('browsers without WebGL2 receive a useful fallback instead of a loading loop',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'WebGL2RenderingContext',{value:undefined,configurable:true}))
  await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#loadingStage')).toContainText('needs WebGL 2')
  await expect(page.locator('#loading [role=progressbar]')).toBeHidden()
  await expect(page.getByRole('link',{name:/Visit yuwilliam.com/i})).toBeVisible()
})
test('a failed WebGL2 context allocation remains recoverable',async({page})=>{
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:get.call(this,type,...args)
    }
  })
  await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#loadingStage')).toContainText('WebGL 2 could not start',ready)
  await expect(page.locator('#loading [role=progressbar]')).toBeHidden()
  expect(errors).toEqual([])
})
