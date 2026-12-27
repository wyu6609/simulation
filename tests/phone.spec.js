import { test, expect } from '@playwright/test'

const ready = { timeout: 30_000 }
const siteURL = 'https://www.yuwilliam.com/'

async function expectSleepingDesk(page) {
  await expect(page.locator('#pose')).toHaveAccessibleName('Stand up')
  await expect(page.locator('#monitor')).toBeHidden()
  await expect(page.locator('#game')).not.toHaveClass(/desk-locked|reading/)
  await expect(page.locator('#zoom')).toHaveAttribute('aria-pressed', 'false')
}

async function expectColdDesk(page) {
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expectSleepingDesk(page)
  expect(await page.locator('#desktopSite').getAttribute('src')).toBeNull()
}

async function wakeDesk(page, mobile) {
  const canvas = page.locator('#view')
  if (mobile) await canvas.tap()
  else await canvas.click()
  await expect(page.locator('#monitor')).toHaveClass(/online/, ready)
  await expect(page.locator('#monitor')).toBeVisible(ready)
  await expect(page.locator('#game')).toHaveClass(/desk-locked/)
}

for (const mobile of [true, false]) {
  test.describe(mobile ? 'touch phone' : 'desktop phone', () => {
    test.use(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {})
    // The multi-step round trips also run on single-worker software WebGL.
    test.describe.configure({ timeout: 120_000 })
    test('Controls opens Simulation Lite in the current tab', async ({ page, context }) => {
      const lite = 'https://wyu6609.github.io/simulation-lite/'
      await page.addInitScript(() => {
        localStorage.setItem('simulation:intro:v1','seen')
        localStorage.setItem('simulation:sound','off')
      })
      await page.route('https://api.open-meteo.com/**', r => r.fulfill({
        json: { current: { weather_code: 0, temperature_2m: 68, cloud_cover: 15 } },
      }))
      await page.route(siteURL+'**', r=>r.fulfill({contentType:'text/html',body:'Portfolio'}))
      await context.route(lite, r=>r.fulfill({contentType:'text/html',body:'Simulation Lite'}))
      await page.goto('./?quality=ultra-low',{waitUntil:'domcontentloaded'})
      await page.locator('#help').click()
      const menu = page.locator('#manual')
      await expect(menu.locator('#safeMode')).toBeVisible()
      await expect(menu.locator('#showPerformance')).toBeVisible()
      await expect(menu.getByText('Running slowly?')).toBeVisible()
      const link = menu.getByRole('link',{name:'Try Simulation Lite'})
      await expect(link).toHaveAttribute('href',lite)
      await expect(link).toBeInViewport()
      if (mobile) await link.tap()
      else await link.click()
      await expect(page).toHaveURL(lite)
      expect(context.pages()).toHaveLength(1)
    })

    test('wake the desk once, then browse without camera movement or media interruptions', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(() => {
        localStorage.setItem('simulation:intro:v1', 'seen')
        localStorage.setItem('simulation:sound', 'off')
      })
      await page.route('https://api.open-meteo.com/**', r => r.fulfill({
        json: { current: { weather_code: 0, temperature_2m: 68, cloud_cover: 15 } },
      }))
      await page.route(siteURL + '**', r => r.fulfill({
        contentType: 'text/html', body: `<!doctype html>
          <style>body { height: 300vh } button { position: fixed; inset: 0; width: 100%; height: 100% }</style>
          <button>Play</button>
          <script>
            window.pauses = 0
            const button = document.querySelector('button')
            button.onclick = () => { button.textContent = 'Playing' }
            addEventListener('message', e => {
              if (e.source !== parent || e.data !== 'simulation:stand') return
              window.pauses++
              button.textContent = 'Paused'
            })
          </script>`,
      }))
      await page.goto('./?quality=ultra-low', {waitUntil:'domcontentloaded'})
      const monitor = page.locator('#monitor')
      await expectColdDesk(page)
      await wakeDesk(page, mobile)
      const site = page.frame({ url: siteURL })
      const player = site.getByRole('button')
      await expect(player).toHaveText('Play')
      const transform = () => monitor.evaluate(el => el.style.transform)
      const center = await transform()
      expect(center).toBeTruthy()
      await site.evaluate(() => window.scrollTo(0,250))
      // The next real tap at the same coordinates must reach the live iframe.
      const { width, height } = page.viewportSize()
      if (mobile) await page.touchscreen.tap(width / 2, height / 2)
      else await page.mouse.click(width / 2, height / 2)
      await expect(player).toHaveText('Playing')
      await page.mouse.move(15,180)
      await page.mouse.down()
      await page.mouse.move(17,180)
      await expect(player).toHaveText('Playing')
      await page.mouse.move(115,180,{steps:5})
      await page.mouse.up()
      const nextDraw = () => page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await nextDraw()
      expect(await transform()).toBe(center)
      await page.locator('#view').focus()
      await page.keyboard.down('ArrowRight')
      await nextDraw()
      await page.keyboard.up('ArrowRight')
      expect(await transform()).toBe(center)
      await expect(monitor).toBeVisible()
      await expect(player).toHaveText('Playing')
      expect(await site.evaluate(() => [window.pauses,scrollY])).toEqual([0,250])
      await expect(page.locator('#pose')).toHaveAccessibleName('Stand up')
      await page.keyboard.press('Escape')
      await expectSleepingDesk(page)
      await expect(page.locator('#view')).toBeFocused()
      await expect.poll(() => site.evaluate(() => window.pauses)).toBe(1)
      await wakeDesk(page, mobile)
      await expect(player).toHaveText('Paused')
      expect(await site.evaluate(() => [window.pauses,scrollY])).toEqual([1,250])
      await page.keyboard.press('f')
      await expect(page.locator('#pose')).toHaveAccessibleName('Desk View')
      await expect(monitor).toBeHidden()
    })

    test('outside taps and Escape leave only the active display, never on drag or bezel taps', async ({ page }) => {
      // Repeated phone/desk transitions on desktop SwiftShader can exceed two minutes.
      if (!mobile && process.env.CI) test.setTimeout(180_000)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(() => {
        localStorage.setItem('simulation:intro:v1', 'seen')
        localStorage.setItem('simulation:sound', 'off')
      })
      await page.route('https://api.open-meteo.com/**', r => r.fulfill({
        json: { current: { weather_code: 0, temperature_2m: 68, cloud_cover: 15 } },
      }))
      await page.route(siteURL + '**', r => r.fulfill({
        contentType: 'text/html', body: `<!doctype html><button>Portfolio</button>
          <script>addEventListener('keydown', e => {
            if (e.key === 'Escape') parent.postMessage('simulation:escape', '*')
            if (e.code === 'KeyZ') parent.postMessage('simulation:zoom', '*')
          })</script>`,
      }))
      await page.goto('./?quality=low', {waitUntil:'domcontentloaded'})
      const monitor = page.locator('#monitor'), pose = page.locator('#pose')
      const phone = page.locator('#phone'), zoom = page.locator('#zoom')
      const tap = (x,y) => mobile ? page.touchscreen.tap(x,y) : page.mouse.click(x,y)
      const {width,height} = page.viewportSize()
      const sky = () => tap(width / 2, height * .085)
      const side = () => tap(12, height / 2)
      const seated = () => expect(pose).toHaveAccessibleName('Stand up')
      const standing = () => expect(pose).toHaveAccessibleName('Desk View')
      await expectColdDesk(page)
      await page.locator('#view').focus()
      await page.keyboard.press('Enter')
      await expect(monitor).toHaveClass(/online/, ready)
      await expect(monitor).toBeVisible(ready)
      await expect(zoom).toHaveAccessibleName('Read portfolio')
      await expect(zoom.locator('.enlarge')).toBeVisible()
      await expect(zoom.locator('kbd')).toHaveText('Z')
      await expect(zoom.locator('kbd')).toBeVisible({visible: !mobile})
      const before = await monitor.evaluate(el => el.style.transform)
      await page.mouse.move(15, 180)
      await page.mouse.move(55, 180)
      expect(await monitor.evaluate(el => el.style.transform)).toBe(before)
      await page.mouse.down()
      await page.mouse.move(115, 180, { steps:3 })
      await page.mouse.up()
      await seated()
      expect(await monitor.evaluate(el => el.style.transform)).toBe(before)
      await expect(monitor).toBeVisible()
      await sky()
      await expectSleepingDesk(page)
      await page.keyboard.press('z')
      await expect(monitor).toHaveClass(/zoomed/)
      await expect(zoom).toHaveAccessibleName('Back to desk')
      await page.keyboard.press('Escape')
      await expectSleepingDesk(page)
      await page.keyboard.press('Escape')
      await standing()
      await page.keyboard.press('z')
      await expect(monitor).toHaveClass(/zoomed/)
      await expect(zoom).toHaveAccessibleName('Resume walking')
      await expect(phone).toBeHidden()
      await page.keyboard.press('z')
      await expect(monitor).toBeHidden()
      await standing()
      await page.keyboard.press('z')
      await zoom.click()
      await expect(monitor).toBeHidden()
      await standing()
      await phone.click()
      await expect(monitor).toHaveClass(/phone-mode/)
      await expect(zoom).toHaveAccessibleName('Enlarge')
      await expect(zoom.locator('kbd')).toBeVisible({visible: !mobile})
      await page.frameLocator('#desktopSite').getByRole('button').focus()
      await page.keyboard.press('z')
      await expect(monitor).toHaveClass(/zoomed/)
      await expect(zoom).toHaveAccessibleName('Back to phone')
      await page.keyboard.press('z')
      await expect(monitor).not.toHaveClass(/zoomed/)
      await expect(monitor).toHaveClass(/phone-mode/)
      const box = await monitor.boundingBox()
      await tap(box.x + box.width / 2, box.y + box.height * .027)
      await tap(box.x - 2, box.y + box.height / 2)
      await page.mouse.move(12, 180)
      await page.mouse.down()
      await page.mouse.move(55, 180)
      await page.mouse.up()
      await expect(phone).toHaveAttribute('aria-pressed','true')
      await side()
      await expect(phone).toHaveAttribute('aria-pressed','false')
      await standing()
      await page.keyboard.press('g')
      await expectSleepingDesk(page)
      await phone.click()
      await expect(monitor).toHaveClass(/phone-mode/)
      await page.keyboard.press('Escape')
      await expectSleepingDesk(page)
      await expect(monitor).not.toHaveClass(/phone-mode/)
      await wakeDesk(page, mobile)
      await page.locator('#help').click()
      await page.keyboard.press('Escape')
      await expect(page.locator('#manual')).toBeHidden()
      await seated()
      await page.evaluate(() => window.postMessage('simulation:escape','*'))
      const portfolio = page.frameLocator('#desktopSite').getByRole('button')
      await portfolio.focus()
      // Also exercise the ordering where the dialog's queued close arrives late.
      await page.locator('#manual').dispatchEvent('close')
      await expect(portfolio).toBeFocused()
      await seated()
      // The focused portfolio forwards Escape across the frame boundary.
      await page.keyboard.press('Escape')
      await expectSleepingDesk(page)
      await wakeDesk(page, mobile)
      await pose.click()
      await standing()
      if (!mobile) {
        await phone.click()
        await zoom.click()
        await expect(monitor).toHaveClass(/zoomed/)
        await side()
        await standing()
        await page.keyboard.press('g')
        await zoom.click()
        await expect(monitor).toHaveClass(/zoomed/)
        await side()
        await expectSleepingDesk(page)
        await page.keyboard.press('Escape')
        await standing()
      }
    })

    test('navigate on glass, enlarge, pause on exit and resume the same portfolio', async ({ page, context, browserName }) => {
      if (!mobile && process.env.CI) test.setTimeout(180_000)
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      await page.addInitScript(() => {
        localStorage.setItem('simulation:intro:v1', 'seen')
        localStorage.setItem('simulation:sound', 'off')
      })
      await context.route('https://api.open-meteo.com/**', r =>
        r.fulfill({ json: { current: { weather_code: 0, temperature_2m: 68, cloud_cover: 15 } } }))
      await context.route(siteURL + '**', r => r.fulfill({ contentType: 'text/html', body: `
        <!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body{min-height:2400px;margin:0}a{display:block;text-align:center;padding:35px}</style>
        <a href="/blog">Blog</a>
        ${r.request().url() === siteURL ? '' : '<input aria-label="Search"><h1>Blog</h1>'}
        <script>
          window.stands = 0
          addEventListener('message', e => {
            if (e.source === parent && e.data === 'simulation:stand') window.stands++
          })
        </script>` }))
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('./?quality=low', { waitUntil: 'domcontentloaded' })
      const monitor = page.locator('#monitor'), frame = page.locator('#desktopSite')
      const button = page.locator('#phone'), zoom = page.locator('#zoom')
      const site = page.frameLocator('#desktopSite')
      await expectColdDesk(page)
      const original = await frame.elementHandle()
      await page.locator('#pose').click()
      await expect(page.locator('#pose')).toHaveAttribute('aria-keyshortcuts', 'G')
      await expect(button).toHaveAccessibleName('Phone View')
      await expect(page.locator('#pose svg')).toBeVisible()
      await expect(button.locator('svg')).toBeVisible()
      if (mobile) await button.tap()
      else await page.keyboard.press('e')
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect(monitor).toBeVisible(ready)
      await expect(monitor).toHaveClass(/online/, ready)
      await expect(monitor).toHaveClass(/phone-mode/)
      await expect(frame).not.toHaveAttribute('inert', '')
      expect(await frame.evaluate(f => [f.clientWidth, f.clientHeight, f.offsetTop])).toEqual([390, 796, 48])
      expect(await monitor.evaluate(n => {
        const pill = getComputedStyle(n, '::before')
        return parseFloat(pill.top) + parseFloat(pill.height) < n.querySelector('iframe').offsetTop
      })).toBe(true)
      // Real screen coordinates catch any transparent layer capturing taps.
      const box = await frame.boundingBox()
      const x = box.x + box.width / 2, y = box.y + box.height * 44 / 796
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await expect(site.getByRole('heading', { name: 'Blog' })).toBeVisible()
      await expect(monitor).not.toHaveClass(/zoomed/)
      const search = site.getByRole('textbox')
      await search.fill('waterfront')
      await zoom.click()
      await expect(monitor).toHaveClass(/zoomed/)
      await expect(zoom).toContainText('Back to phone')
      expect(await frame.evaluate(n => n.clientWidth)).toBeLessThanOrEqual(470)
      await zoom.click()
      await expect(monitor).not.toHaveClass(/zoomed/)
      await expect(search).toHaveValue('waterfront')
      // Mobile WebKit has no mouse wheel input in Playwright.
      if (mobile && browserName === 'webkit') await search.evaluate(() => window.scrollBy(0, 280))
      else {
        // Reacquire the interactive glass after the reader resizes the iframe.
        await frame.hover()
        await page.mouse.wheel(0, 280)
      }
      const scrollY = () => search.evaluate(() => window.scrollY)
      await expect.poll(scrollY, ready).toBeGreaterThan(0)
      const offset = await scrollY()
      await button.click()
      await expect(monitor).toBeHidden()
      const blog = page.frame({ url: siteURL + 'blog' })
      await expect.poll(() => blog.evaluate(() => window.stands)).toBe(1)
      await button.click()
      await expect(monitor).toBeVisible(ready)
      await expect.poll(scrollY).toBe(offset)
      await expect(search).toHaveValue('waterfront')
      await button.click()
      await page.keyboard.press('g')
      await expectSleepingDesk(page)
      await button.click()
      await expect(monitor).toHaveClass(/phone-mode/)
      await expect(search).toHaveValue('waterfront')
      await button.click()
      await expectSleepingDesk(page)
      await wakeDesk(page, mobile)
      await expect(monitor).not.toHaveClass(/phone-mode/)
      expect(await frame.evaluate((n, old) => n === old, original)).toBe(true)
      expect(await frame.evaluate(n => [n.clientWidth, n.clientHeight, n.offsetTop])).toEqual([1440, 600, 0])
      await expect(search).toHaveValue('waterfront')
      expect(errors).toEqual([])
    })
  })
}
