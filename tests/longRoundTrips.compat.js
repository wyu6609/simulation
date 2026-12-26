import {test,expect} from '@playwright/test'
const ready={timeout:90000}
test('long Safe Mode repeated garage round trips retain a bounded apartment scene',async({page})=>{
  test.skip(process.env.SIMULATION_LONG_COMPAT!=='1','Opt-in multi-trip stress')
  test.setTimeout(300000)
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  test.skip(!available,'This host cannot allocate WebGL2')
  const errors=[],crashes=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('crash',()=>crashes.push('renderer crashed'))
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.setViewportSize({width:720,height:450})
  await page.goto('./?quality=ultra-low&debug=performance',{waitUntil:'domcontentloaded'})
  const monitor=page.locator('#monitor'),floor=page.locator('#floor'),pose=page.locator('#pose'),stats=page.locator('#performance')
  await expect(monitor).toHaveClass(/online/,ready)
  await expect(stats).toContainText('ultra-low',ready)
  const advance=async(angle,target)=>{
    await page.mouse.move(65,233);await page.mouse.down()
    await page.mouse.move(65+720*angle/3.8,233);await page.mouse.up()
    await page.keyboard.down('w')
    try{await expect(target).toBeVisible(ready)}finally{await page.keyboard.up('w')}
  }
  const memory=async()=>{
    // The overlay deliberately samples attached resource estimates at
    // 2.5-second intervals. Allow one full interval after a floor change.
    await page.waitForTimeout(3000)
    const text=await stats.textContent()
    const m=/Est\. MiB\s+([\d.]+) mesh\s+([\d.]+) textures/.exec(text)
    expect(m).not.toBeNull()
    return {mesh:Number(m[1]),textures:Number(m[2])}
  }
  let warm
  for(let i=1;i<=4;i++){
    await page.keyboard.press('f');await page.keyboard.press('r')
    await advance(2.49,page.locator('#rest').filter({hasText:'laundry closet'}))
    await advance(.91,page.locator('#doorExit'))
    await page.keyboard.press('f')
    await expect(floor).toHaveText('B1',ready)
    await expect(pose).toHaveAccessibleName('Return to Apartment Desk',ready)
    const bay=await memory()
    // Alternate portrait and landscape while the dense garage is live.
    await page.setViewportSize({width:390,height:844})
    await page.mouse.move(55,210);await page.mouse.down();await page.mouse.move(230,210,{steps:8});await page.mouse.up()
    await page.setViewportSize({width:720,height:450})
    await pose.click()
    await expect(floor).toHaveText('Floor 38',ready)
    await expect(pose).toContainText('Stand up',ready)
    await expect(monitor).toBeVisible(ready)
    const back=await memory()
    if(i===2)warm=back
    if(i>2){expect(back.mesh).toBeLessThanOrEqual(warm.mesh+.5);expect(back.textures).toBeLessThanOrEqual(warm.textures+.5)}
    const gl=await page.locator('#view').evaluate(c=>{const g=c.getContext('webgl2');return {lost:g.isContextLost(),error:g.getError()}})
    expect(gl).toEqual({lost:false,error:0})
    console.log(JSON.stringify({engine:test.info().project.name,trip:i,bay,back}))
  }
  expect(crashes).toEqual([])
  expect(errors).toEqual([])
})
