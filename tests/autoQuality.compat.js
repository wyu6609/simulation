import {test,expect} from '@playwright/test'
const ready={timeout:90000}
test.use({viewport:{width:440,height:956},deviceScaleFactor:3})

test.beforeEach(async({page,browserName})=>{
  test.skip(browserName==='firefox','iOS browser profile is exercised in Chromium and WebKit')
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title>'}))
  await page.addInitScript(({browserName})=>{
    const ua='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 '+
      (browserName==='chromium'?'CriOS/142.0':'Version/26.0')+' Mobile Safari/604.1'
    for(const [key,value] of Object.entries({userAgent:ua,platform:'iPhone',hardwareConcurrency:4,deviceMemory:undefined,maxTouchPoints:5}))
      Object.defineProperty(navigator,key,{configurable:true,value})
    for(const [key,value] of Object.entries({width:440,height:956}))
      Object.defineProperty(screen,key,{configurable:true,value})
    const get=WebGL2RenderingContext.prototype.getParameter
    WebGL2RenderingContext.prototype.getParameter=function(param) {
      if(param===this.RENDERER)return 'Apple GPU'
      const value=get.call(this,param)
      return param===this.MAX_TEXTURE_SIZE||param===this.MAX_RENDERBUFFER_SIZE?Math.min(8192,value):value
    }
    const ext=WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension=function(name) {
      if(name==='WEBGL_debug_renderer_info')return null
      if(location.search.includes('nohdr=1')&&/color_buffer_(half_)?float/i.test(name))return null
      return ext.call(this,name)
    }
  },{browserName})
})

test('masked large iPhone receives the capability-based recommendation and keeps explicit overrides',async({page,browserName})=>{
  test.setTimeout(180000)
  await page.goto('./?quality=auto',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible(ready)
  const select=page.locator('#quality'),hint=page.locator('#qualityHint')
  const highSupported=await select.locator('option[value=high]').isEnabled()
  if(browserName==='chromium')expect(highSupported).toBe(true)
  console.log(browserName+' masked iPhone: '+await hint.getAttribute('data-recommended-tier'))
  await expect(hint).toHaveAttribute('data-recommended-tier',highSupported?'high':'low')
  await expect(hint).toHaveAttribute('data-auto-ceiling',highSupported?'high':'low')
  await expect(select).toHaveValue('auto')
  if(highSupported)await expect(hint).toHaveAttribute('data-recommendation-reason','strong-apple-capabilities')
  // A saved explicit Low must win even when the heuristic recommends High.
  await select.evaluate(el=>{el.value='low';el.dispatchEvent(new Event('change',{bubbles:true}))})
  await expect(select).toHaveValue('low')
  expect(await page.evaluate(()=>localStorage.getItem('simulation:graphics'))).toBe('low')
  await page.goto('./?quality=invalid&debug=performance',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible(ready)
  await expect(select).toHaveValue('low')
  await expect(hint).toHaveAttribute('data-recommended-tier',highSupported?'high':'low')
  // A valid explicit URL still has priority over a saved manual setting.
  await page.goto('./?quality=ultra-low',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible(ready)
  await expect(select).toHaveValue('ultra-low')
  expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
})

test('a large Apple screen cannot override unsupported float render targets',async({page})=>{
  await page.goto('./?quality=auto&nohdr=1',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#controls')).toBeVisible(ready)
  await expect(page.locator('#qualityHint')).toHaveAttribute('data-recommended-tier','low')
  await expect(page.locator('#qualityHint')).toHaveAttribute('data-auto-ceiling','low')
  await expect(page.locator('#quality option[value=high]')).toBeDisabled()
  await expect(page.locator('#quality')).toHaveValue('auto')
})
