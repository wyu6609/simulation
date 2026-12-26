import {test,expect} from '@playwright/test'
test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
test('an interrupted Auto boot starts Safe, leaves Auto selected, and clears the marker',async({page,context})=>{
  test.setTimeout(120000)
  await context.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await context.route('https://www.yuwilliam.com/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title>'}))
  await page.addInitScript(()=>{
    if (new URLSearchParams(location.search).has('recover')) {
      sessionStorage.setItem('simulation:starting:v1',String(Date.now()-1000))
      localStorage.setItem('simulation:graphics','auto')
    }
    Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>8})
    Object.defineProperty(navigator,'deviceMemory',{get:()=>8})
  })
  await page.goto('./?quality=auto&recover=1',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible({timeout:45000})
  await expect(page.locator('#quality')).toHaveValue('auto')
  await expect(page.locator('#qualityHint')).toContainText('Safe Mode active')
  expect(await page.locator('#view').evaluate(canvas=>canvas.width/canvas.clientWidth)).toBeLessThan(.7)
  expect(await page.evaluate(()=>localStorage.getItem('simulation:graphics'))).toBe('auto')
  expect(await page.evaluate(()=>sessionStorage.getItem('simulation:starting:v1'))).toBe(null)
  await page.goto('./?quality=high&recover=1',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible({timeout:45000})
  await expect(page.locator('#quality')).toHaveValue('high')
})
