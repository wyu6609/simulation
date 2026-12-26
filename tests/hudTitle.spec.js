import { test, expect } from '@playwright/test'

test('Daydream Sim fits the original brand footprint at every HUD breakpoint',async ({ page }) => {
  // This is a CSS regression, not a WebGL benchmark. Load the real built
  // HTML, stylesheet and local fonts without booting the apartment.
  await page.route('**/*',route => route.request().resourceType()==='script' ? route.abort() : route.continue())
  await page.goto(process.env.SIMULATION_URL || './',{waitUntil:'domcontentloaded'})
  await expect(page).toHaveTitle('Daydream Sim | William Yu')
  await expect(page.locator('.identity h1')).toHaveText('DAYDREAM SIM')
  for (const [width,height] of [[320,568],[390,844],[430,932],[844,390],[768,1024],[1440,900],[1920,1080]]) {
    await page.setViewportSize({width,height})
    const { before,after } = await page.evaluate(async()=>{
      await document.fonts.ready
      const title = document.querySelector('.identity h1')
      const span = title.firstElementChild
      const els = ['.identity','.identity img','.identity h1','.identity p','#portfolio']
      function measure() {
        return els.map(s=>{
          const {x,y,width,height} = document.querySelector(s).getBoundingClientRect()
          return [x,y,width,height]
        })
      }
      const after = { boxes:measure(), glyphs:span.getBoundingClientRect().width }
      // Compare against the old unmodified h1 with its original CSS.
      title.textContent = 'Simulation'
      const range = document.createRange()
      range.selectNodeContents(title)
      const before = { boxes:measure(), glyphs:range.getBoundingClientRect().width }
      title.replaceChildren(span)
      return { before,after }
    })
    for (let i=0;i<before.boxes.length;i++) for (let j=0;j<4;j++) {
      expect(Math.abs(before.boxes[i][j]-after.boxes[i][j]),`HUD box ${i}, axis ${j} at ${width}x${height}`).toBeLessThan(.3)
    }
    expect(after.glyphs-before.glyphs,`title growth at ${width}x${height}`).toBeLessThan(.1)
    expect(before.glyphs-after.glyphs,`title at ${width}x${height}`).toBeLessThan(1)
  }
})
