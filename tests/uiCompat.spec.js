import {test,expect} from '@playwright/test'

test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'no-preference'})
test('missing animation and inert APIs leave desk, reader and walking usable',async({page})=>{
  test.setTimeout(100000)
  await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.addInitScript(()=>{
    delete HTMLElement.prototype.inert
    Object.defineProperty(Element.prototype,'animate',{value:undefined,configurable:true})
  })
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
  const canvas=page.locator('#view'), pose=page.locator('#pose'), frame=page.locator('#desktopSite'), zoom=page.locator('#zoom')
  await expect(page.locator('#monitor')).toHaveClass(/online/,{timeout:45000})
  await expect(frame).toHaveAttribute('tabindex','0')
  expect(await frame.getAttribute('inert')).toBeNull()
  await zoom.tap()
  await expect(canvas).toHaveAttribute('inert','')
  await expect(canvas).toHaveAttribute('tabindex','-1')
  await expect(canvas).toHaveAttribute('aria-hidden','true')
  await expect(canvas).toHaveCSS('pointer-events','none')
  await zoom.tap()
  await expect(canvas).toHaveAttribute('tabindex','0')
  expect(await canvas.getAttribute('inert')).toBeNull()
  await pose.tap()
  await expect(frame).toHaveAttribute('inert','')
  await expect(frame).toHaveAttribute('tabindex','-1')
  await pose.tap()
  await expect(page.locator('#monitor')).toHaveClass(/online/)
  expect(await frame.getAttribute('inert')).toBeNull()
  expect(errors).toEqual([])
})
