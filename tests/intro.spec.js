import { test, expect } from '@playwright/test'

test.use({viewport:{width:360,height:740},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
test.beforeEach(async({context})=>{
  await context.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await context.route('https://www.yuwilliam.com/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
})
test('first visit can choose Safe Mode before graphics allocation and remembers the choice',async({page})=>{
  test.setTimeout(100000)
  await page.addInitScript(()=>{
    window.glStarts=0
    const context=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args) {
      if(type==='webgl2') window.glStarts++
      return context.call(this,type,...args)
    }
  })
  await page.goto('./',{waitUntil:'domcontentloaded'})
  const intro=page.getByRole('dialog',{name:'Welcome to Daydream Sim'})
  await expect(intro).toBeVisible()
  expect(await page.evaluate(()=>window.glStarts)).toBe(0)
  await page.setViewportSize({width:740,height:360})
  await expect(intro.getByRole('button',{name:'Start in Safe Mode'})).toBeInViewport()
  await intro.getByRole('button',{name:'Start in Safe Mode'}).tap()
  await expect(intro).toBeHidden()
  await expect(page.locator('#controls')).toBeVisible({timeout:45000})
  await expect(page.locator('#quality')).toHaveValue('ultra-low')
  expect(await page.evaluate(()=>localStorage.getItem('simulation:graphics'))).toBe('ultra-low')
  await page.reload({waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible({timeout:45000})
  await expect(intro).toBeHidden()
  await expect(page.locator('#quality')).toHaveValue('ultra-low')
})
test('explicit graphics link bypasses onboarding',async({page})=>{
  await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible({timeout:45000})
  await expect(page.locator('#intro')).toBeHidden()
  await expect(page.locator('#quality')).toHaveValue('low')
})
