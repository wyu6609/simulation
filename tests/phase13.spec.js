import { test, expect } from '@playwright/test'

test.use({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true, reducedMotion:'reduce' })

test('slow Android-class workload survives desk swipes, B1 pans and desk return',async ({page,context},testInfo)=>{
  test.setTimeout(180_000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await context.route('https://api.open-meteo.com/**',route=>route.fulfill({
    json:{current:{weather_code:0,temperature_2m:60,cloud_cover:12}}
  }))
  await context.route('https://www.yuwilliam.com/**',route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1><a href="/projects">Projects</a>'
  }))
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible({timeout:90000})
  const view=page.locator('#view')
  const swipe=async (x,y,end,steps=8)=>{
    const finger={id:1,x,y}
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]})
    try {
      for(let i=1;i<=steps;i++) await cdp.send('Input.dispatchTouchEvent',{
        type:'touchMove',touchPoints:[{...finger,x:x+(end-x)*i/steps}]
      })
    } finally {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
  }
  const frame=()=>view.screenshot({timeout:60000})
  const before=await frame()
  await swipe(60,190,320)
  await expect.poll(async()=>Buffer.compare(await frame(),before),{timeout:30000}).not.toBe(0)
  for(let i=0;i<2;i++) {
    await swipe(320,190,60)
    await swipe(60,190,320)
  }
  await page.screenshot({path:testInfo.outputPath('desk-pan.png')})
  // A share link enters exactly the same garage module as the door.
  await page.goto('./?quality=low&view=garage',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#floor')).toHaveText('B1',{timeout:90000})
  await expect(page.locator('#pose')).toHaveAccessibleName('Return to Apartment Desk',{timeout:90000})
  const bay=await frame()
  await swipe(60,230,260)
  await expect.poll(async()=>Buffer.compare(await frame(),bay),{timeout:30000}).not.toBe(0)
  await swipe(260,230,60)
  await page.screenshot({path:testInfo.outputPath('garage-pan.png')})
  await page.locator('#pose').tap()
  await expect(page.locator('#floor')).toHaveText('Floor 38',{timeout:60000})
  await expect(page.locator('#pose')).toContainText('Stand up',{timeout:60000})
  expect(errors).toEqual([])
})
