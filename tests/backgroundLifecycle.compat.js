
import {test,expect} from '@playwright/test'
import { wakeDesk } from './wakeDesk.js'
const ready={timeout:90000}

test('mobile-friendly graphics pause and resume across hidden and cached page transitions',async({page})=>{
  test.setTimeout(180000)
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  test.skip(!available,'This host cannot allocate WebGL2')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  // Model the page lifecycle events, without assuming a headless browser
  // creates real BFCache entries or has the phone OS's timer throttling.
  await page.addInitScript(()=>{
    let hidden=false,draws=0
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden})
    const proto=WebGL2RenderingContext.prototype
    for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const original=proto[name]
      proto[name]=function(...args){draws++;return original.apply(this,args)}
    }
    window.testGraphicsDraws=()=>draws
    window.testGraphicsVisibility=value=>{
      hidden=value
      document.dispatchEvent(new Event('visibilitychange'))
    }
    window.testGraphicsPage=value=>window.dispatchEvent(new PageTransitionEvent(value?'pagehide':'pageshow',{persisted:true}))
  })
  await page.goto('./?quality=ultra-low&view=garage',{waitUntil:'domcontentloaded'})
  const floor=page.locator('#floor'),pose=page.locator('#pose')
  await expect(floor).toHaveText('B1',ready)
  await expect(page.locator('#loading')).toBeHidden(ready)
  const drawCount=()=>page.evaluate(()=>window.testGraphicsDraws())
  for(const place of ['B1','Floor 38']){
    await expect(floor).toHaveText(place,ready)
    for(const cached of [false,true]){
      // Exercise a cached navigation without relying on visibilitychange
      // ordering. A pageshow must wake the paused renderer.
      if(cached)await page.evaluate(()=>window.testGraphicsPage(true))
      else await page.evaluate(()=>window.testGraphicsVisibility(true))
      const paused=await drawCount()
      await page.waitForTimeout(cached?250:2000)
      expect(await drawCount()).toBe(paused)
      if(cached)await page.evaluate(()=>window.testGraphicsPage(false))
      else await page.evaluate(()=>window.testGraphicsVisibility(false))
      await expect.poll(drawCount,ready).toBeGreaterThan(paused)
      await expect(floor).toHaveText(place)
      await expect(page.locator('#quality')).toHaveValue('ultra-low')
      const gl=await page.locator('#view').evaluate(c=>{const g=c.getContext('webgl2');return {lost:g.isContextLost(),error:g.getError()}})
      expect(gl).toEqual({lost:false,error:0})
      await page.mouse.move(60,200);await page.mouse.down();await page.mouse.move(125,200,{steps:6});await page.mouse.up()
    }
    if(place==='B1'){
      await pose.click()
      await expect(floor).toHaveText('Floor 38',ready)
      await wakeDesk(page,ready)
    }
  }
  expect(errors).toEqual([])
})
