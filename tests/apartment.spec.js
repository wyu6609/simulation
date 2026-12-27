import { test, expect } from '@playwright/test'
import { wakeDesk } from './wakeDesk.js'

const destination = 'https://www.yuwilliam.com/'
const projectsURL = new URL('/projects', destination).href
const live = process.env.SIMULATION_URL
const errors = new WeakMap()
const ready = { timeout: 25_000 }

test.beforeEach(async ({ page, context }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page).push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.get(page).push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.get(page).push(r.status() + ' ' + r.url())
  })
  await page.addInitScript(() => localStorage.setItem('simulation:intro:v1', 'seen'))
  // Exercise a real cross-origin browsing context without a network dependency in CI.
  if (!live) {
    await context.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({ json: { current: { weather_code: 71, temperature_2m: 29, cloud_cover: 92 } } }),
    )
    await context.route('https://www.yuwilliam.com/**', (route) => {
      const url = route.request().url()
      if (url !== destination && url !== projectsURL) return route.fulfill({ status: 404 })
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><link rel="icon" href="data:,"><style>
          body { margin: 0; min-height: 200vh; font: 24px system-ui; text-align: center }
          nav { padding: 24px }
        </style><nav><a href="/projects">Projects</a></nav>
        <h1>${url === projectsURL ? 'Projects' : 'William Yu'}</h1>
        ${url === projectsURL ? '<input type="search" aria-label="Search projects">' : ''}`,
      })
    })
  }
  await page.goto(live || './', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#controls')).toBeVisible({ timeout: 25_000 })
  await expect(page.locator('#portfolio')).toHaveAttribute('href', destination)
  await expect(page.locator('#portfolio')).toHaveAttribute('target', '_blank')
  await expect(page.locator('#view')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

async function opensSite(page) {
  const [site] = await Promise.all([
    page.context().waitForEvent('page', { timeout: 30_000 }),
    page.locator('#portfolio').click(),
  ])
  await expect(site).toHaveURL(destination, ready)
  await expect(site.getByRole('heading', { name: /William Yu/ })).toBeVisible(ready)
  await site.close()
}

// Browser automation can misplace clicks inside perspective-transformed iframes.
// Project the real in-frame link center through the same CSS transform as the browser.
async function projectsPoint(page, mobile = false) {
  const name = live && mobile ? /View projects/i : 'Projects'
  const link = page.frameLocator('#desktopSite').getByRole('link', { name, exact: true }).first()
  await expect(link).toBeVisible(ready)
  const center = await link.evaluate((node) => {
    const r = node.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  return page.locator('#monitor').evaluate((node, { x, y }) => {
    const matrix = new DOMMatrix(getComputedStyle(node).transform)
    const point = matrix.transformPoint({ x, y })
    return { x: node.offsetLeft + point.x / point.w, y: node.offsetTop + point.y / point.w }
  }, center)
}

// Read just the center patch at the next draw. A changing camera should replace
// the pixels there, independent of the title, HUD, blinking cats and water.
async function patch(page, average = false) {
  return page.evaluate(
    (average) => {
      // The locked desk and controls dialog render at 15 Hz. A display
      // callback may land on a skipped frame with a discarded WebGL buffer.
      // Sample after Three finishes the next actual draw, before paint.
      const canvas = document.querySelector('#view')
      const gl = canvas.getContext('webgl2')
      return new Promise(resolve => {
        const clear = gl.clear
        gl.clear = function (mask) {
          gl.clear = clear
          queueMicrotask(sample)
          return clear.call(this, mask)
        }
        function sample() {
          const w = average ? Math.round(16 * canvas.width / innerWidth) || 1 : 3,
            h = average ? w : 1,
            pixels = new Uint8Array(w * h * 4)
          gl.readPixels(
            Math.floor(canvas.width / 2),
            Math.floor(canvas.height / 2),
            w,
            h,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels,
          )
          if (!average) return resolve([...pixels])
          // Compare the same CSS area at every adaptive buffer size. Three
          // neighboring texels can straddle a grid line at a lower resolution.
          const rgba = [0, 0, 0, 0]
          for (let i = 0; i < pixels.length; i++) rgba[i % 4] += pixels[i]
          resolve(rgba.map(sum => sum / (w * h)))
        }
      })
    },
    average,
  )
}

// Read the lens that actually rendered the apartment, not an app-side
// target value. World-aligned room materials use the main camera's
// projection matrix, which still exists on the direct low-tier path.
async function roomLens(page) {
  return page.evaluateHandle(() => {
    const gl = document.querySelector('#view').getContext('webgl2')
    const use = gl.useProgram
    const locations = new WeakMap()
    let current
    gl.useProgram = function (program) {
      use.call(gl, program)
      if (!program) return
      if (!locations.has(program)) {
        const room = gl.getUniformLocation(program, 'roomLight')
        locations.set(program, room && gl.getUniformLocation(program, 'projectionMatrix'))
      }
      if (locations.get(program)) current = program
    }
    return {
      vertical() {
        if (!current || !gl.isProgram(current)) return 0
        const matrix = gl.getUniform(current, locations.get(current))
        return matrix && matrix[11] === -1 ? Math.atan(1 / matrix[5]) * 360 / Math.PI : 0
      },
      restore() { gl.useProgram = use },
    }
  })
}

async function seatedDeskFraming(page, mobile) {
  test.setTimeout(120_000)
  await expect(page.locator('#loading')).toBeHidden(ready)
  const monitor = page.locator('#monitor')
  const lock = page.locator('#deskLockScreen')
  const pose = page.locator('#pose')
  const hint = page.locator('#lookHint')
  const expectLock = async () => {
    if (!mobile) return expect(lock).toBeHidden()
    await expect(lock).toBeVisible(ready)
    const { width, height } = page.viewportSize()
    const detail = await lock.evaluate((node) => {
      const canvas = node.querySelector('canvas')
      const view = document.querySelector('#view')
      const gl = view.getContext('webgl2')
      const style = getComputedStyle(node)
      return {
        artwork: [canvas.width, canvas.height],
        pointerEvents: style.pointerEvents,
        transform: style.transform,
        clip: style.clipPath,
        view: [view.clientWidth, view.clientHeight],
        buffer: [view.width, view.height],
        drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      }
    })
    expect(detail.artwork).toEqual([1080, 450])
    expect(detail.pointerEvents).toBe('none')
    expect(detail.transform).toMatch(/^matrix3d\(/)
    expect(detail.clip).toMatch(/^polygon\(/)
    expect(detail.view).toEqual([width, height])
    // The sharper artwork has its own existing canvas; the GL buffer must
    // still obey the previous adaptive mobile resolution caps.
    expect(detail.drawingBuffer).toEqual(detail.buffer)
    expect(detail.buffer[0]).toBeLessThanOrEqual(Math.round(width * 1.25))
    expect(detail.buffer[1]).toBeLessThanOrEqual(Math.round(height * 1.25))
    expect(Math.abs(detail.buffer[0] / detail.buffer[1] - width / height)).toBeLessThan(.02)
  }
  const expectCue = async () => {
    await expect(hint).toBeVisible()
    await expect.poll(() => hint.evaluate(node => Number(getComputedStyle(node).opacity)), {timeout:3000})
      .toBeGreaterThan(0.25)
  }
  const { width, height } = page.viewportSize()
  const tap = (x, y) => mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
  const press = button => mobile ? button.tap() : button.click()
  const lens = await roomLens(page)
  const vertical = () => lens.evaluate(lens => lens.vertical())
  const horizontal = async () => Math.atan(Math.tan((await vertical()) * Math.PI / 360) * width / height) * 360 / Math.PI
  try {
    await expect(monitor).toBeHidden()
    await expect(pose).toHaveAccessibleName('Stand up')
    await expectLock()
    await expect(page.locator('#desktopSite')).not.toHaveAttribute('src', /.+/)
    if (mobile) {
      // A real touch at the monitor must still reach the 3D picking path,
      // rather than the high-resolution decorative canvas.
      expect(await page.evaluate(({ width, height }) => document.elementFromPoint(width / 2, height / 2)?.id, { width, height })).toBe('view')
      expect(await lock.locator('canvas').evaluate(canvas => canvas.getContext('2d').getImageData(10, 10, 1, 1).data[3])).toBe(255)
    }
    // The portrait touchscreen uses a tighter, cat-oriented 91° horizontal
    // overview at both full-height and embedded iPhone viewport sizes.
    if (mobile) {
      const portraitFov = (w, h) => Math.atan(Math.tan(91 * Math.PI / 360) * h / w) * 360 / Math.PI
      await expect.poll(vertical, ready).toBeCloseTo(portraitFov(width, height), 0)
      await page.setViewportSize({ width: 440, height: 748 })
      await expect.poll(vertical, ready).toBeCloseTo(portraitFov(440, 748), 0)
      await expectLock()
      // Rotation must keep the existing landscape lens, not the new one.
      await page.setViewportSize({ width: height, height: width })
      await expect.poll(vertical, ready).toBeCloseTo(100, 0)
      await expectLock()
      await page.setViewportSize({ width, height })
      await expect.poll(vertical, ready).toBeCloseTo(portraitFov(width, height), 0)
      await expectLock()
    } else {
      await expect.poll(horizontal, ready).toBeCloseTo(125, 0)
    }
    const wide = await vertical()
    await tap(width / 2, height / 2)
    await expect(monitor).toHaveClass(/\bonline\b/, ready)
    await expect(lock).toBeHidden()
    await expect(hint).toBeHidden()
    // The active portfolio retains the previous close framing and tap
    // margin; only a wake or explicit reader action narrows the lens.
    // These are the previously shipped close-up lenses at 1152×720 and
    // 390×844. Keep them rather than scaling the close-up with the new
    // wide sleeping desk.
    const close = mobile ? 111.37 : 48.27
    await expect.poll(vertical, ready).toBeCloseTo(close, 0)
    expect(wide - close).toBeGreaterThan(12)
    await expect.poll(async () => (await monitor.boundingBox()).width / width, ready)
      .toBeGreaterThan(mobile ? 0.88 : 0.80)
    const panel = await monitor.boundingBox()
    expect(panel.width / width).toBeLessThan(mobile ? 0.96 : 0.93)
    expect(Math.abs(panel.x + panel.width / 2 - width / 2)).toBeLessThan(width * .03)
    await tap(12, height / 2)
    await expect(monitor).toBeHidden(ready)
    await expect(pose).toHaveAccessibleName('Stand up')
    await expectCue()
    await expect.poll(vertical, ready).toBeCloseTo(wide, 1)
    await expectLock()
    if (mobile) {
      const phone = page.locator('#phone')
      await press(phone)
      await expect(monitor).toHaveClass(/phone-mode/)
      await expect(lock).toBeHidden()
      await press(phone)
      await expect(phone).toHaveAttribute('aria-pressed', 'false')
      await expectLock()
    }
    // Looking cancels the cue. Re-entering the desk restores the cue
    // even after the visitor already knows the look controls.
    if (mobile) {
      const cdp = await page.context().newCDPSession(page)
      const swipe = async delta => {
        await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:width / 2,y:height / 2}] })
        await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:width / 2+delta,y:height / 2}] })
        await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
      }
      await swipe(140)
      // A seated look to the side smoothly narrows the lens. Facing the
      // room should no longer use the monitor-centered ultra-wide lens.
      await expect.poll(vertical, ready).toBeLessThan(wide - 5)
      await expect.poll(vertical, ready).toBeGreaterThan(90)
      await expect(lock).toBeHidden()
      await swipe(140)
      await cdp.detach()
      await expect.poll(vertical, ready).toBeCloseTo(85, 0)
      await expect(lock).toBeHidden()
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('simulation.look.v1'))?.learned), ready)
        .toBe(true)
    } else {
      await page.mouse.move(width / 2,height / 2)
      await page.mouse.down()
      await page.mouse.move(width / 2+45,height / 2)
      await page.mouse.up()
    }
    await expect(hint).toBeHidden()
    if (mobile) {
      await page.keyboard.press('r')
      await expectLock()
    }
    await press(pose)
    await expect(pose).toHaveAccessibleName('Desk View')
    await expect(lock).toBeHidden()
    await press(pose)
    await expect(pose).toHaveAccessibleName('Stand up')
    await expectCue()
    await expect(monitor).toBeHidden()
    await expect.poll(vertical, ready).toBeCloseTo(wide, 1)
    await expectLock()
    await tap(width / 2, height / 2)
    await expect(monitor).toHaveClass(/\bonline\b/, ready)
    await expect(lock).toBeHidden()
    await expect(hint).toBeHidden()
    await expect.poll(vertical, ready).toBeCloseTo(close, 0)
  } finally {
    await lens.evaluate(lens => lens.restore())
    await lens.dispose()
  }
}

test('the seated desk uses a wide lens and restores it with a fresh look cue after browsing', async ({page}) => {
  await seatedDeskFraming(page, false)
})

async function firstInputAtDesk(page, input) {
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#monitor')).toBeHidden()
  // Don't use page.evaluate before the gesture. It may give the page
  // user activation, masking a missing input listener.
  const [city] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/audio/city.mp3'), ready),
    input(),
  ])
  expect(city.ok()).toBe(true)
  await expect(page.locator('#pose')).toContainText('Stand up')
}

test('mouse movement prepares the apartment audio before standing up', async ({ page }) => {
  await firstInputAtDesk(page, () => page.mouse.move(225, 170))
})

test('the monitor browses projects and keeps its page through zoom and walking', async ({ page }) => {
  // The full multi-step journey uses software-rendered WebGL on CI. Keep
  // all per-action assertions intact, with the same overall budget as live.
  test.setTimeout(120_000)
  await expect(page.locator('#pose')).toContainText('Stand up')
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#monitor')).toBeHidden()
  expect(await page.locator('#desktopSite').getAttribute('src')).toBeNull()
  await page.locator('#view').click()
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
  const frame = page.locator('#desktopSite')
  const site = await (await frame.elementHandle()).contentFrame()
  await expect(site.getByRole('heading', { name: /William Yu/ })).toBeVisible(ready)
  expect(site.url()).toBe(destination)
  await expect(frame).toHaveCSS('pointer-events', 'auto')
  const { x, y } = await projectsPoint(page)
  await page.mouse.click(x, y)
  await expect.poll(() => new URL(site.url()).pathname, ready).toMatch(/^\/projects\/?$/)
  expect(page.context().pages()).toHaveLength(1)
  if (!live) {
    await expect(site.getByRole('heading', { name: 'Projects' })).toBeVisible()
    await page.mouse.wheel(0, 400)
    await expect.poll(() => site.evaluate(() => window.scrollY), ready).toBeGreaterThan(0)
  }
  const zoom = page.locator('#zoom')
  const width = (await frame.boundingBox()).width
  expect(width / page.viewportSize().width).toBeGreaterThan(0.80)
  expect(width / page.viewportSize().width).toBeLessThan(0.93)
  await zoom.click()
  await expect(zoom).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await frame.boundingBox())?.width, ready).toBeGreaterThan(width)
  await page.keyboard.press('f')
  await expect(zoom).toHaveAttribute('aria-pressed', 'true')
  await zoom.click()
  await expect(zoom).toHaveAttribute('aria-pressed', 'false')
  if (!live) {
    await site.evaluate(() => {
      window.stands = 0
      window.addEventListener('message', e => {
        if (e.source === parent && e.data === 'simulation:stand') window.stands++
      })
    })
  }
  await page.locator('#pose').click()
  await expect(page.locator('#pose')).toContainText('Desk View')
  await expect(page.locator('#monitor')).toBeHidden(ready)
  await expect(zoom).toBeHidden()
  await page.locator('#pose').click()
  await expect(frame).toHaveAttribute('inert', '')
  await wakeDesk(page, ready)
  expect(await frame.evaluate((node) => node.inert)).toBe(false)
  expect(site.isDetached()).toBe(false)
  expect(new URL(site.url()).pathname).toMatch(/^\/projects\/?$/)
  if (!live) {
    expect(await site.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(await site.evaluate(() => window.stands)).toBe(1)
  }
})

test('the direct portfolio link opens a separate tab while walking', async ({ page }) => {
  await page.keyboard.press('f')
  await expect(page.locator('#pose')).toContainText('Desk View')
  await opensSite(page)
})

test('only the portfolio origin receives location access on the monitor', async ({ page, context }) => {
  await wakeDesk(page, ready)
  const frame = page.locator('#desktopSite')
  const site = await (await frame.elementHandle()).contentFrame()
  const policy = await frame.evaluate((node) => ({
    portfolio: node.featurePolicy.allowsFeature('geolocation', 'https://www.yuwilliam.com'),
    other: node.featurePolicy.allowsFeature('geolocation', 'https://example.org'),
  }))
  expect(policy).toEqual({ portfolio: true, other: false })
  await context.setGeolocation({ latitude: 51.5054, longitude: -0.1276 })
  await context.grantPermissions(['geolocation'])
  const position = await site.evaluate(() => new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.latitude, coords.longitude]),
      (error) => reject(new Error(error.message)),
      { timeout: 5000 },
    )
  }))
  expect(position).toEqual([51.5054, -0.1276])
})

test('keyboard movement and drag change the scene, and sitting restores the desk', async ({ page }) => {
  test.setTimeout(120_000)
  await wakeDesk(page, ready)
  await page.locator('#help').click()
  await expect(page.locator('#manual')).toBeVisible()
  await expect(page.locator('#manual dl kbd').first()).toBeVisible()
  await expect(page.locator('#manual dl kbd').filter({hasText: /^F$/})).toHaveCount(1)
  await expect(page.locator('#manual dl')).toContainText('Read or enlarge portfolio')
  expect(await page.locator('#manual dl').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await expect(page.locator('#manual dl .touch').first()).toBeHidden()
  await expect(page.getByRole('checkbox', { name: 'Reduce motion' })).toHaveCount(0)
  await expect(page.locator('#sound')).toBeChecked()
  // A software renderer can drop from bloom to direct rendering during
  // the walk. Compare the same lighting pipeline at both camera poses.
  await page.locator('#quality').selectOption('medium')
  await page.keyboard.press('Escape')
  const home = await patch(page, true)
  const screen = page.locator('#monitor')
  const framing = await screen.evaluate((node) => node.style.transform)
  expect(framing).toBeTruthy()
  expect(home[3]).toBe(255)
  const pose = page.locator('#pose')
  await page.keyboard.press('g')
  await expect(pose).toHaveAccessibleName('Stand up')
  await expect(pose).toHaveAttribute('aria-keyshortcuts', 'F')
  await expect(pose.locator('kbd')).toHaveText('F')
  await page.keyboard.press('f')
  await expect(page.locator('#move')).toBeVisible()
  await expect(pose).toHaveAttribute('aria-keyshortcuts', 'G')
  await expect(pose.locator('kbd')).toHaveText('G')
  expect(await patch(page, true)).not.toEqual(home)
  const stand = await patch(page)
  await page.keyboard.down('w')
  try {
    await expect.poll(() => patch(page), { timeout: 8000 }).not.toEqual(stand)
  } finally {
    await page.keyboard.up('w')
  }
  const walk = await patch(page)
  await page.mouse.move(420, 325)
  await page.mouse.down()
  await page.mouse.move(815, 415, { steps: 5 })
  await page.mouse.up()
  expect(await patch(page)).not.toEqual(walk)
  await page.keyboard.press('g')
  await expect(page.locator('#move')).toBeHidden()
  await expect(pose).toHaveAttribute('aria-keyshortcuts', 'F')
  // Adaptive resolution can change subpixel texture samples by a shade.
  // The physical camera projection and the interactive panel must match exactly.
  await wakeDesk(page, ready)
  await expect.poll(() => screen.evaluate((node) => node.style.transform)).toBe(framing)
  const restored = await patch(page, true)
  expect(Math.max(...restored.map((value, i) => Math.abs(value - home[i])))).toBeLessThanOrEqual(2)
})

test('cat and monitor have separate interaction targets, dragging the screen opens no new tab', async ({
  page,
}) => {
  await wakeDesk(page, ready)
  const lens = await roomLens(page)
  // The close-up covers most of the desk. Dismiss it before petting a cat.
  await page.mouse.click(15, 260)
  await expect(page.locator('#monitor')).toBeHidden()
  await expect(page.locator('#pose')).toHaveAccessibleName('Stand up')
  const { width, height } = page.viewportSize()
  const aspect = width / height
  const horizontal = async () => Math.atan(Math.tan(await lens.evaluate(lens => lens.vertical()) * Math.PI / 360) * aspect) * 360 / Math.PI
  await expect.poll(horizontal, ready).toBeCloseTo(125, 0)
  // Reproject the original scene rays to the wide sleeping lens. The
  // seat/eye pose has not changed, so the same cats remain the targets.
  const oldFov = 77 + 8 * Math.max(0, Math.min(1, (1.65-aspect)/1.2))
  const scale = Math.tan(oldFov * Math.PI / 360) / Math.tan(await lens.evaluate(lens => lens.vertical()) * Math.PI / 360)
  const move = (x, y) => page.mouse.move(width/2 + (x-width/2)*scale, height/2 + (y-height/2)*scale)
  const click = (x, y) => page.mouse.click(width/2 + (x-width/2)*scale, height/2 + (y-height/2)*scale)
  await lens.evaluate(lens => lens.restore())
  await lens.dispose()
  // Both the sleeping and watchful tabbies are within reach from the desk.
  for (const [x, y] of [
    [1040, 260],
    [1005, 455],
  ]) {
    await move(880, 350)
    await expect(page.locator('#view')).not.toHaveClass(/action/)
    await move(x, y)
    await expect(page.locator('#view')).toHaveClass(/action/)
    await click(x, y)
  }
  await page.mouse.move(550, 370)
  await page.mouse.down()
  await page.mouse.move(290, 300, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('r')
  expect(page.context().pages()).toHaveLength(1)
  await expect(page.locator('#portfolio')).toBeVisible()
})

async function useFurniture(page, mobile, action, yaw) {
  const sit = page.locator('#rest')
  const pose = page.locator('#pose')
  const move = page.locator(mobile ? '#joy' : '#move')
  const press = (button, key) => mobile ? button.tap() : page.keyboard.press(key)
  // The sound mixer plays a UI click for each button click in capture phase.
  await page.evaluate(() => {
    window.seatClicks = 0
    document.addEventListener('click', event => {
      if (event.target.closest('#pose, #rest')) window.seatClicks++
    }, true)
  })
  await expect(sit).toBeHidden()
  await press(pose, 'f')
  await expect(move).toBeVisible()
  // Aim from the desk either along the sofa aisle or through the bedroom
  // doorway. Both routes end at the furniture, even on slow CI renderers.
  await page.keyboard.press('r')
  const { width, height } = page.viewportSize()
  const start = width * (yaw > 0 ? 0.85 : 0.1)
  await page.mouse.move(start, height / 2)
  await page.mouse.down()
  await page.mouse.move(start - Math.max(590, width) * yaw / 3.8, height / 2)
  await page.mouse.up()
  await page.keyboard.down('w')
  try {
    // The door prompt can appear on the way to the bed.
    await expect(sit.filter({ hasText: action })).toBeVisible(ready)
  } finally {
    await page.keyboard.up('w')
  }
  // A remark starts when the player settles. If controls accidentally skip
  // the whole animation, it will already be visible on the first frame.
  await sit.evaluate((button, mobile) => {
    const target = mobile ? button : window
    target.addEventListener(mobile ? 'click' : 'keydown', () => {
      window.firstSeatFrame = new Promise(resolve => requestAnimationFrame(() => {
        resolve(document.querySelector('#remark').hidden)
      }))
    }, { once: true })
  }, mobile)
  await press(sit, 'f')
  expect(await page.evaluate(() => window.firstSeatFrame)).toBe(true)
  await expect(pose).toContainText(action === 'Lie in bed' ? 'Get up' : 'Stand up')
  await expect(sit).toBeHidden()
  await expect(move).toBeHidden()
  await expect(page.locator('#monitor')).toBeHidden()
  if (mobile) await page.setViewportSize({ width: height, height: width })
  await expect(page.locator('#remark')).toBeVisible(ready)
  await page.keyboard.press('g')
  await expect(pose).toHaveAttribute('aria-keyshortcuts', 'F')
  await expect(move).toBeHidden()
  await press(pose, 'f')
  await expect(move).toBeVisible()
  await expect(page.locator('#remark')).toBeVisible()
  await expect(pose).toContainText('Desk View')
  await expect(pose).toHaveAttribute('aria-keyshortcuts', 'G')
  expect(await page.evaluate(() => window.seatClicks)).toBe(mobile ? 3 : 0)
  await press(pose, 'g')
  await wakeDesk(page, ready)
}

async function useDeskChair(page, mobile) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await wakeDesk(page, ready)
  const pose = page.locator('#pose')
  const chair = page.getByRole('button', { name:'Sit at desk' })
  const move = page.locator(mobile ? '#joy' : '#move')
  const press = button => mobile ? button.tap() : page.keyboard.press('f')
  await press(pose)
  await expect(pose).toHaveAccessibleName('Desk View')
  await expect(chair).toBeHidden()
  await page.keyboard.press('r')
  const { width, height } = page.viewportSize()
  const x = width * 0.8
  await page.mouse.move(x, height / 2)
  await page.mouse.down()
  await page.mouse.move(x - Math.max(590, width) * 0.92 / 3.8, height / 2)
  await page.mouse.up()
  await expect(chair).toBeInViewport(ready)
  await expect(chair).toHaveAttribute('aria-keyshortcuts','F')
  await expect(page.locator('#phone')).toBeHidden()
  await page.keyboard.press('e')
  await expect(page.locator('#phone')).toHaveAttribute('aria-pressed','false')
  await expect(pose).toBeHidden()
  await expect(move).toBeVisible()
  if (mobile) await expect(page.locator('#fullscreen')).toBeInViewport()

  for (const key of ['s','w']) {
    await page.keyboard.down(key)
    try {
      await expect(key === 's' ? pose : chair).toBeVisible(ready)
      await expect(key === 's' ? chair : pose).toBeHidden()
      await expect(page.locator('#phone')).toBeVisible({visible:key === 's'})
    } finally {
      await page.keyboard.up(key)
    }
  }
  await press(chair)
  await expect(page.locator('#lookHint')).toBeVisible()
  await expect(chair).toBeHidden()
  await expect(pose).toBeVisible()
  await expect(pose).toHaveAccessibleName('Stand up')
  await expect(move).toBeHidden()
  // Leave mid-sentence, before a slow audio request or later cue can finish.
  const caption = page.locator('#remark')
  await expect(caption).toBeVisible()
  await press(pose)
  await expect(move).toBeVisible()
  await expect(caption).toBeHidden({ timeout: 1000 })
  await expect(caption).toHaveText('')
  await page.keyboard.press('g')
  await expect(caption).toBeVisible()
  await wakeDesk(page, ready)
}

test('the desk chair replaces Desk View nearby and F seats the player', async ({ page }) => {
  await useDeskChair(page, false)
})

test('F sits on the couch and stands back up, G returns to the desk', async ({ page }) => {
  await useFurniture(page, false, 'Sit on couch', Math.PI / 2)
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('the seated desk uses a wide lens and restores it with a fresh look cue on touch', async ({page}) => {
    await seatedDeskFraming(page, true)
  })
  test('tapping the sleeping monitor starts the apartment audio', async ({ page }) => {
    const { width, height } = page.viewportSize()
    await firstInputAtDesk(page, () => page.touchscreen.tap(width / 2, height / 2))
  })
  test('the phone reader suspends WebGL in both orientations and resumes at the desk', async ({ page }) => {
    await wakeDesk(page, ready)
    const reader = page.locator('#zoom')
    const view = page.locator('#view')
    // Three clears its target on every render, including offscreen reflections.
    const passes = await view.evaluateHandle(canvas => {
      let count = 0
      const gl = canvas.getContext('webgl2')
      const clear = gl.clear
      gl.clear = function (mask) {
        count++
        return clear.call(this, mask)
      }
      return () => count
    })
    const count = () => passes.evaluate(read => read())
    await expect.poll(count).toBeGreaterThan(0)
    await reader.tap()
    await expect(reader).toHaveAttribute('aria-pressed', 'true')
    const paused = await count()
    for (const [width, height] of [[390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height })
      // Wait for a weather tick rather than relying on a fixed sleep.
      const before = await page.locator('#localTime').evaluate(node => {
        const now = Date.now
        Date.now = () => now() + 120_000
        return node.textContent
      })
      await expect(page.locator('#localTime')).not.toHaveText(before)
      expect(await count()).toBe(paused)
    }
    await reader.tap()
    await expect.poll(count).toBeGreaterThan(paused)
    await expect.poll(() => view.evaluate(canvas => canvas.width / canvas.height)).toBeCloseTo(844 / 390, 2)
    await expect(page.locator('#monitor.online')).toBeVisible(ready)
    await passes.dispose()
  })
  test('phone and enlarged reader share an indeterminate bar until the portfolio loads', async ({ page }) => {
    test.skip(!!live, 'Requires a controlled portfolio response')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const response = await delayPortfolio(page)
    const monitor = page.locator('#monitor')
    const bar = monitor.locator('[role="progressbar"]')
    try {
      await page.locator('#phone').tap()
      await expect(monitor).toHaveClass(/phone-mode/)
      await expect(bar).toBeVisible(ready)
      await expect(bar).toHaveAccessibleName('Loading portfolio')
      await expect(bar).not.toHaveAttribute('aria-valuenow')
      expect(await bar.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none')
      await page.locator('#zoom').tap()
      await expect(monitor).toHaveClass(/zoomed/)
      await expect(bar).toBeVisible()
    } finally {
      response.release()
    }
    await expect(monitor).toHaveClass(/online/, ready)
    await expect(bar).toBeHidden()
    await expect(page.frameLocator('#desktopSite').getByRole('heading')).toHaveText('William Yu')
    expect(response.requests()).toBe(1)
  })

  test('read projects at phone width and resume a search after rotating and returning', async ({ page }) => {
    const reader = page.locator('#zoom')
    const frame = page.locator('#desktopSite')
    const site = page.frameLocator('#desktopSite')
    const dimensions = () => frame.evaluate((el) => [el.clientWidth, el.clientHeight])
    await expect(reader).toHaveAccessibleName('Read portfolio')
    await reader.tap()
    await expect(reader).toHaveAccessibleName('Back to desk')
    await expect(page.locator('#pose')).toBeHidden()
    await expect(page.locator('#monitor')).toHaveClass(/online/, ready)
    await expect.poll(dimensions).toEqual([390, 796])
    await site.getByRole('link', { name: live ? 'View projects' : 'Projects', exact: true }).first().tap()
    const search = site.getByRole('searchbox', { name: 'Search projects' })
    await search.fill('pearl')
    for (const [width, height] of [[320, 568], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(dimensions).toEqual([width, height - 48])
      const [back, link, full] = await Promise.all(
        [reader, page.locator('#portfolio'), page.locator('#fullscreen')].map((el) => el.boundingBox()),
      )
      expect(back.x + back.width).toBeLessThanOrEqual(link.x)
      expect(link.x + link.width).toBeLessThanOrEqual(full.x)
      expect(full.x + full.width).toBeLessThanOrEqual(width)
      await expect(search).toHaveValue('pearl')
    }
    await reader.tap()
    await expect.poll(dimensions).toEqual([1440, 600])
    await page.locator('#pose').tap()
    await expect(page.locator('#joy')).toBeVisible()
    await page.locator('#pose').tap()
    await expect(reader).toHaveAccessibleName('Read portfolio')
    await reader.tap()
    await expect(search).toHaveValue('pearl')
    await page.keyboard.press('Escape')
    await expect(reader).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#monitor')).toBeHidden()
    await expect(page.locator('#pose')).toHaveAccessibleName('Stand up')
    await expect(page.locator('#joy')).toBeHidden()
    await expect(page.locator('#view')).toBeFocused()
  })
  test('tap the desk chair prompt to return to the monitor', async ({ page }) => {
    await useDeskChair(page, true)
  })
  test('tap to sit on the couch, rotate, stand and return to the desk', async ({ page }) => {
    await useFurniture(page, true, 'Sit on couch', Math.PI / 2)
  })
  test('walk through the pocket door, lie in bed and get up in landscape', async ({ page }) => {
    await useFurniture(page, true, 'Lie in bed', -1.805)
  })
  test('phone switches graphics tiers and shows frame and memory telemetry', async ({ page }) => {
    await wakeDesk(page, ready)
    await page.locator('#help').tap()
    await expect(page.locator('#quality')).toBeInViewport()
    await expect(page.locator('#quality option')).toHaveText(['Auto (Recommended)','Ultra-low (Speed)','Low (Performance)','Medium (Balanced)','High (Ultra quality)'])
    await expect(page.locator('#qualityHint')).not.toBeEmpty()
    const safe = page.getByRole('checkbox', { name: 'Low-Spec Safe Mode' })
    const quality = page.locator('#quality')
    await expect(quality).toHaveValue('auto')
    await safe.check()
    await expect(quality).toHaveValue('ultra-low')
    await page.locator('#showPerformance').check()
    const stats = page.locator('#performance')
    await expect(stats).toContainText('Tier 0 · ultra-low · Manual',ready)
    await expect(stats).toContainText('p95')
    await expect(stats).toContainText('Active peak')
    await expect(stats).toContainText(/>50 ms \d+\/\d+/)
    await expect(stats).toContainText(/Shader programs [1-9]\d*/)
    await expect(stats).toContainText('DPR')
    await expect(stats).toContainText('textures')
    await expect(stats).toContainText('Post  0.0 MiB')
    await expect.poll(async () => (await patch(page, true))[3], ready).toBe(255)
    await safe.uncheck()
    await expect(quality).toHaveValue('auto')
    await expect(stats).toContainText('Auto',ready)
    await quality.selectOption('low')
    await safe.check()
    await expect(quality).toHaveValue('ultra-low')
    await safe.uncheck()
    await expect(quality).toHaveValue('low')
    await expect(stats).toContainText('Tier 1 · low · Manual', ready)
    await page.locator('#showPerformance').uncheck()
    await expect(stats).toHaveCount(0)
    await page.getByRole('button', { name: 'Close controls' }).tap()
  })
  test('phone can use the monitor, stand, walk with a joystick and sit', async ({ page }) => {
    test.setTimeout(120_000)
    const logo = await page.locator('.identity').boundingBox()
    const link = await page.locator('#portfolio').boundingBox()
    expect(logo.x + logo.width).toBeLessThan(link.x)
    await expect(page.locator('#loading')).toBeHidden(ready)
    await page.locator('#view').tap()
    await expect(page.locator('#monitor.online')).toBeVisible(ready)
    const panel = await page.locator('#monitor').boundingBox()
    expect(panel.width / page.viewportSize().width).toBeGreaterThan(0.88)
    expect(panel.width / page.viewportSize().width).toBeLessThan(0.96)
    expect(panel.height / page.viewportSize().height).toBeLessThan(0.2)
    expect(panel.width / panel.height).toBeCloseTo(2.4, 0)
    expect(panel.x).toBeGreaterThan(0)
    expect(panel.x + panel.width).toBeLessThan(page.viewportSize().width)
    const site = await (await page.locator('#desktopSite').elementHandle()).contentFrame()
    await expect(site.getByRole('heading', { name: /William Yu/ })).toBeVisible(ready)
    expect(await site.evaluate(() => [innerWidth, innerHeight])).toEqual([1440, 600])
    const point = await projectsPoint(page, true)
    await page.touchscreen.tap(point.x, point.y)
    await expect.poll(() => new URL(site.url()).pathname, ready).toMatch(/^\/projects\/?$/)
    if (!live) {
      await expect(page.frameLocator('#desktopSite').getByRole('heading', { name: 'Projects' })).toBeVisible(
        ready,
      )
    }
    await page.locator('#zoom').tap()
    await expect(page.locator('#zoom')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('#zoom').tap()
    await expect(page.locator('#zoom')).toHaveAttribute('aria-pressed', 'false')
    await page.locator('#help').tap()
    await expect(page.locator('#manual dl kbd').first()).toBeHidden()
    await expect(page.locator('#manual dl .touch').first()).toBeVisible()
    expect(await page.locator('#manual').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
    await expect(page.getByRole('checkbox', { name: 'Reduce motion' })).toHaveCount(0)
    await expect(page.locator('#sensitivity')).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Invert Y' })).not.toBeChecked()
    await page.getByRole('button', { name: 'Close controls' }).tap()
    await page.locator('#pose').tap()
    await expect(page.locator('#joy')).toBeVisible()
    await expect(page.locator('#pose')).toContainText('Desk View')
    await expect(page.locator('#monitor')).toBeHidden(ready)
    const joy = await page.locator('#joy').boundingBox()
    // A turn can leave the center pixels on identical upholstery. Measure
    // the rendered camera's heading, independent of movement and lighting.
    const heading = await page.evaluateHandle(() => {
      const gl = document.querySelector('#view').getContext('webgl2')
      return new Promise(resolve => {
        // The wall and floor batches are world-aligned, so their
        // model-view matrices track the rendered camera. On the direct
        // path the GPU can optimize viewMatrix out of every visible
        // program once the reflective desk glass leaves the frame.
        const use = gl.useProgram
        const locations = new WeakMap()
        let current
        gl.useProgram = function (program) {
          use.call(gl, program)
          if (!program) return
          if (!locations.has(program)) {
            const room = gl.getUniformLocation(program, 'roomLight')
            locations.set(program, room && gl.getUniformLocation(program, 'modelViewMatrix'))
          }
          if (!locations.get(program)) return
          if (!current) resolve(() => {
            const view = gl.getUniform(current, locations.get(current))
            return Math.atan2(-view[8], view[0])
          })
          current = program
        }
      })
    })
    const yaw = () => heading.evaluate(read => read())
    // The joystick becomes visible before the desk exit finishes. Start
    // the movement check at the settled portrait heading.
    await expect.poll(yaw, ready).toBeCloseTo(1.63, 2)
    const thumbCenter = async () => {
      const thumb = await page.locator('#joy span').boundingBox()
      return { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 }
    }
    const before = await patch(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const x = joy.x + joy.width / 2,
      y = joy.y + joy.height / 2
    const stick = { id: 1, x, y }
    const look = { id: 2, x: 310, y: 390 }
    await touch('touchStart', [stick, look])
    try {
      stick.y -= 35
      await touch('touchMove', [stick, look])
      await expect.poll(() => patch(page), { timeout: 8000 }).not.toEqual(before)
      // Keep the joystick finger down but centered to isolate the camera drag.
      stick.y = y
      await touch('touchMove', [stick, look])
      const walked = await yaw()
      // Another fingertip losing capture must not cancel either active touch.
      await page.evaluate(() => {
        for (const id of ['view', 'joy']) {
          document.getElementById(id).dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 998 }))
        }
      })
      look.x -= 125
      await touch('touchMove', [stick, look])
      await expect.poll(yaw, { timeout: 8000 }).toBeGreaterThan(walked + 0.5)
      const turned = await yaw()
      // The second finger can still turn while the joystick is deflected.
      stick.y -= 35
      look.x += 105
      look.y -= 45
      await touch('touchMove', [stick, look])
      // CDP can acknowledge a touch before the compositor dispatches it.
      await expect.poll(async () => (await thumbCenter()).y).toBeLessThan(y - 15)
      await expect.poll(yaw, { timeout: 8000 }).toBeLessThan(turned - 0.5)
    } finally {
      await touch('touchEnd')
      await heading.dispose()
    }
    await expect.poll(async () => (await thumbCenter()).x).toBeCloseTo(x, 0)
    await expect.poll(async () => (await thumbCenter()).y).toBeCloseTo(y, 0)
    // The two joystick movements can end beside the chair. Only one
    // desk action should be available at the final camera position.
    await page.getByRole('button', { name: /^(Desk View|Sit at desk)$/ }).tap()
    await expect(page.locator('#joy')).toBeHidden()
    await wakeDesk(page, ready)
    await expect
      .poll(async () => (await page.locator('#monitor').boundingBox()).height)
      .toBeCloseTo(panel.height, 0)
    await expect(page.locator('#portfolio')).toBeVisible()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('#pose')).toBeInViewport()
    await expect(page.locator('#portfolio')).toBeInViewport()
    await expect
      .poll(async () => (await page.locator('#monitor').boundingBox()).width, ready)
      .toBeGreaterThan(420)
    expect((await page.locator('#monitor').boundingBox()).width).toBeLessThan(470)
    expect(await site.evaluate(() => [innerWidth, innerHeight])).toEqual([1440, 600])
    expect(site.isDetached()).toBe(false)
    expect(new URL(site.url()).pathname).toMatch(/^\/projects\/?$/)
    if (!live) {
      await site.goto(destination)
      const rotated = await projectsPoint(page)
      await page.touchscreen.tap(rotated.x, rotated.y)
      await expect(site.getByRole('heading', { name: 'Projects' })).toBeVisible(ready)
    }
  })
})

async function carryNinja(page, mobile) {
  const pose = page.locator('#pose')
  const pickup = page.locator('#rest')
  const drop = page.locator('#putDown')
  const monitor = page.locator('#monitor')
  const press = (button, key) => mobile ? button.tap() : page.keyboard.press(key)
  await wakeDesk(page, ready)
  await press(pose, 'f')
  await expect(page.locator(mobile ? '#joy' : '#move')).toBeVisible()
  await page.keyboard.press('r')
  await expect(pickup).toHaveText(/Pick up Ninja/, ready)
  await expect(pickup).toBeVisible(ready)
  await press(pickup, 'f')
  await expect(drop).toBeInViewport()
  await expect(pickup).toBeHidden()
  await expect(pose).toBeHidden()
  await expect(drop).toBeEnabled(ready)
  // Test G after the lift completes, when camera controls are active.
  await page.keyboard.press('g')
  await expect(pose).toBeHidden()
  await expect(monitor).toBeHidden()

  // Face the clear floor to the right of the desk.
  const { width, height } = page.viewportSize()
  const x = width * 0.1, y = height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + Math.max(590, width) * 1.85 / 3.8, y)
  await page.mouse.up()
  await expect(drop).toContainText('Put down')
  await expect(drop).toBeEnabled(ready)
  await press(drop, 'f')
  await expect(drop).toBeHidden(ready)
  await expect(pose).toBeVisible()
  await expect(pose).toContainText('Desk View')
  // A second interaction must not activate the restored desk control,
  // even after its brief double-tap guard has expired.
  await expect(pose).toBeEnabled(ready)
  await page.keyboard.press('f')
  await expect(monitor).toBeHidden()
  await expect(pose).toContainText('Desk View')
  await expect(drop).toBeHidden()
}

test('F picks up Ninja and puts her down without entering Desk View', async ({ page }) => {
  await carryNinja(page, false)
})

test.describe('carrying on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('tap to pick up Ninja and use the separate Put down button', async ({ page }) => {
    await carryNinja(page, true)
  })
})

test.describe('high-density touch layouts', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
    reducedMotion: 'reduce',
  })
  test('the desk and walking controls fit phones and tablets in both orientations', async ({ page }) => {
    test.setTimeout(120_000)
    await wakeDesk(page, ready)
    await expect(page.locator('#monitor')).toHaveClass(/\bonline\b/, ready)
    const sizes = [
      [320, 568],
      [360, 800],
      [375, 667],
      [390, 844],
      [430, 932],
      [412, 740],
      [568, 320],
      [667, 375],
      [844, 300], // With landscape browser controls visible.
      [844, 390],
      [932, 430],
      [768, 1024],
      [1024, 768],
    ]
    // Keep one WebGL context and one live iframe. Turn around at the last size
    // so testing the walking layout costs just one change of pose.
    for (const walking of [false, true]) {
      if (walking) {
        await page.locator('#pose').tap()
        await expect(page.locator('#joy')).toBeVisible()
        await expect(page.locator('#monitor')).toBeHidden()
      }
      for (const [width, height] of walking ? [...sizes].reverse() : sizes) {
        await page.setViewportSize({ width, height })
        const issues = await page.evaluate(
          async ({ width, height, walking }) => {
            // Let resize and the next Three.js projection finish, then sample all geometry at once.
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
            const issues = []
            const canvas = document.querySelector('#view')
            if (innerWidth !== width || innerHeight !== height || devicePixelRatio !== 3)
              issues.push('unexpected viewport or pixel ratio')
            if (canvas.clientWidth !== width || canvas.clientHeight !== height)
              issues.push('canvas does not fill the viewport')
            const targets = [
              '.identity',
              '#portfolio',
              '#pose',
              '#phone',
              '#fullscreen',
              '#help',
              ...(walking ? ['#joy'] : ['#zoom', '#monitor']),
            ]
            const boxes = []
            for (const selector of targets) {
              const node = document.querySelector(selector)
              const rect = node.getBoundingClientRect()
              const { left, top, right, bottom } = rect
              if (
                !rect.width ||
                !rect.height ||
                left < -1 ||
                top < -1 ||
                right > width + 1 ||
                bottom > height + 1
              )
                issues.push(selector + ' hidden or clipped')
              const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
              if (selector !== '.identity' && !node.contains(hit)) issues.push(selector + ' cannot receive touch')
              if (selector === '#monitor') {
                // Allow for the curve and perspective while keeping all four edges visible.
                // Landscape uses the phone lens. Portrait stays width-limited.
                const expectedWidth = Math.min(width * 0.93, height * (height < 480 ? 1.13 : 1.47))
                if (
                  Math.abs(rect.width - expectedWidth) > expectedWidth * 0.07 ||
                  Math.abs(rect.width / rect.height - 2.4) > 0.12
                )
                  issues.push('unexpected framing of the ultrawide monitor')
                const frame = node.querySelector('iframe')
                if (frame.clientWidth !== 1440 || frame.clientHeight !== 600)
                  issues.push('in-game website has lost its desktop layout')
                for (const [x, y] of [
                  [0.1, 0.08],
                  [0.9, 0.08],
                  [0.1, 0.92],
                  [0.9, 0.92],
                ]) {
                  if (document.elementFromPoint(left + rect.width * x, top + rect.height * y) !== frame)
                    issues.push('site is clipped or cannot receive taps')
                }
              }
              for (const [name, other] of boxes) {
                const dx = Math.min(right, other.right) - Math.max(left, other.left)
                const dy = Math.min(bottom, other.bottom) - Math.max(top, other.top)
                if (dx > 1 && dy > 1) issues.push(selector + ' overlaps ' + name)
              }
              boxes.push([selector, rect])
            }
            return issues
          },
          { width, height, walking },
        )
        expect(issues, `${width}x${height} ${walking ? 'walking' : 'seated'}`).toEqual([])
      }
    }
  })
})

test('B1 opens from the apartment door and G restores the seated projection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' })
  await page.setViewportSize({width:720, height:450})
  await wakeDesk(page, ready)
  const garageAssets = () => page.evaluate(() => performance.getEntriesByType('resource')
    .map(e=>new URL(e.name).pathname).filter(path=>/\/assets\/level-|\/src\/garage\/|\/audio\/pearl\//.test(path)))
  expect(await garageAssets()).toEqual([])
  const progress = page.locator('#loading [role=progressbar]')
  await expect(progress).toHaveAttribute('aria-valuenow','100')
  await page.evaluate(() => {
    const bar = document.querySelector('#loading [role=progressbar]')
    window.b1Stages = []
    new MutationObserver(()=>window.b1Stages.push(+bar.getAttribute('aria-valuenow')))
      .observe(bar,{attributes:true,attributeFilter:['aria-valuenow']})
  })
  const monitor = page.locator('#monitor')
  const projection = await monitor.evaluate(el => el.style.transform)
  await page.keyboard.press('f')
  await page.keyboard.press('r')
  // Walk through the kitchen aisle until the laundry return stops the
  // player. Use the sight lines, never a wall-clock delay, to turn and stop.
  const advance = async (angle, target) => {
    await page.mouse.move(65, 233)
    await page.mouse.down()
    await page.mouse.move(65 + 720 * angle / 3.8, 233)
    await page.mouse.up()
    await page.keyboard.down('w')
    try {
      await expect(target).toBeVisible(ready)
    } finally {
      await page.keyboard.up('w')
    }
  }
  await advance(2.49, page.locator('#rest').filter({ hasText:'laundry closet' }))
  await advance(.91, page.locator('#doorExit'))
  expect(await garageAssets()).toEqual([])
  await page.keyboard.press('f')
  await expect(page.locator('#floor')).toHaveText('B1', ready)
  await expect(progress).toHaveAttribute('aria-valuenow','100',ready)
  expect(await page.evaluate(()=>window.b1Stages)).toEqual(expect.arrayContaining([10,40,62,85,100]))
  expect((await garageAssets()).filter(path=>/\/level[-.]/.test(path))).toHaveLength(1)
  await expect(page.locator('#pose')).toContainText('Return to Apartment Desk')
  await expect(page.locator('#move')).toBeVisible()
  await expect(page.locator('#doorExit')).toBeHidden()
  await expect(page.locator('#zoom')).toBeHidden()
  await expect(page.locator('#putDown')).toBeHidden()
  await page.keyboard.press('z')
  await expect(monitor).toHaveClass(/zoomed/)
  await page.keyboard.press('Escape')
  await expect(monitor).toBeHidden()
  await expect(page.locator('#floor')).toHaveText('B1')
  await page.keyboard.press('g')
  await expect(page.locator('#floor')).toHaveText('Floor 38')
  await expect(page.locator('#pose')).toContainText('Stand up')
  await expect(page.locator('#zoom')).toBeVisible()
  await expect(page.locator('#move')).toBeHidden()
  await wakeDesk(page, ready)
  await expect.poll(() => monitor.evaluate(el => el.style.transform)).toBe(projection)
})

test.describe('B1 touch', () => {
  test.use({ viewport:{ width:390, height:844 }, hasTouch:true, isMobile:true, reducedMotion:'reduce' })
  test('garage deep link, joystick and tap return work without covering other controls', async ({ page }) => {
    const url = new URL(page.url())
    url.searchParams.set('view','garage')
    url.searchParams.set('quality','ultra-low')
    await page.goto(url.href, { waitUntil:'domcontentloaded' })
    await expect(page.locator('#floor')).toHaveText('B1',ready)
    const pose = page.locator('#pose')
    await expect(pose).toHaveAccessibleName('Return to Apartment Desk')
    const stick = await page.locator('#joy').boundingBox()
    const button = await pose.boundingBox()
    expect(button.x).toBeGreaterThan(stick.x + stick.width)
    expect(button.x + button.width).toBeLessThan((await page.locator('#fullscreen').boundingBox()).x)
    const before = await patch(page)
    const cdp = await page.context().newCDPSession(page)
    const finger = { id:1, x:stick.x+stick.width/2, y:stick.y+stick.height/2 }
    const touch = (type,touchPoints) => cdp.send('Input.dispatchTouchEvent',{ type,touchPoints })
    const thumbY = async () => {
      const thumb = await page.locator('#joy span').boundingBox()
      return thumb.y + thumb.height/2
    }
    await touch('touchStart',[finger])
    try {
      await touch('touchMove',[{ ...finger, y:finger.y-34 }])
      await expect.poll(thumbY,ready).toBeLessThan(finger.y-15)
      await expect.poll(() => patch(page),ready).not.toEqual(before)
    } finally {
      await touch('touchEnd',[])
    }
    // CDP can acknowledge touchEnd before the captured joystick pointer
    // is released. Confirm the stick recentered before the next gesture.
    await expect.poll(thumbY,ready).toBeCloseTo(finger.y,0)
    // Start looking first, then float the left stick above its usual home.
    const right = { id:2, x:302, y:480 }
    const left = { id:3, x:124, y:570 }
    await touch('touchStart',[right])
    await touch('touchStart',[right,left])
    try {
      await expect.poll(thumbY,ready).toBeCloseTo(left.y,0)
      await touch('touchMove',[{...right,x:220},{...left,y:530}])
      await expect.poll(thumbY,ready).toBeLessThan(left.y-15)
      await expect(page.locator('#lookHint')).toBeHidden()
    } finally {
      await touch('touchEnd',[])
    }
    await expect.poll(thumbY,ready).toBeCloseTo(finger.y,0)
    // The narrow garage button stack must not constrain the reader header.
    await page.setViewportSize({ width:320, height:568 })
    await page.keyboard.press('z')
    const resume = page.getByRole('button', { name: 'Resume walking' })
    await expect(resume).toBeVisible()
    const bounds = await resume.boundingBox()
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual((await page.locator('#portfolio').boundingBox()).x)
    await resume.tap()
    await page.setViewportSize({ width:390, height:844 })
    await pose.tap()
    await expect(page.locator('#floor')).toHaveText('Floor 38')
    await expect(page.locator('#joy')).toBeHidden()
    await expect(page.locator('#zoom')).toBeVisible()
    expect(new URL(page.url()).searchParams.has('view')).toBe(false)
  })
})

async function delayPortfolio(page) {
  let requests = 0, release
  const delayed = new Promise(resolve => { release = resolve })
  await page.route(destination, async route => {
    requests++
    await delayed
    await route.fallback()
  })
  return { requests: () => requests, release }
}

test('a slow portfolio response cannot wake a desk after the player locks the screen', async ({ page }) => {
  test.skip(!!live, 'Requires a controlled portfolio response')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { requests, release } = await delayPortfolio(page)
  await expect(page.locator('#loading')).toBeHidden(ready)
  const monitor = page.locator('#monitor')
  const site = page.locator('#desktopSite')
  const bar = monitor.locator('[role="progressbar"]')
  expect(await site.getAttribute('src')).toBeNull()
  await expect(bar).toBeHidden()
  try {
    await page.locator('#view').click()
    await expect(monitor).toHaveClass(/waiting/)
    await expect.poll(requests).toBe(1)
    await expect(bar).toBeVisible(ready)
    await expect(bar).toHaveAccessibleName('Loading portfolio')
    await expect(bar).not.toHaveAttribute('aria-valuenow')
    await expect(site).toHaveAttribute('inert', '')
    await page.keyboard.press('Escape')
    await expect(monitor).toBeHidden()
    await expect(bar).toBeHidden()
    await expect(page.locator('#pose')).toHaveAccessibleName('Stand up')
    await expect(page.locator('#view')).toBeFocused()
  } finally {
    release()
  }
  await expect(site.contentFrame().locator('h1')).toHaveText('William Yu', ready)
  await expect(site).toHaveAttribute('inert', '')
  await expect(monitor).not.toHaveClass(/waiting|online|slow/)
  await wakeDesk(page, ready)
  await expect(site).toHaveAttribute('tabindex', '0')
  await expect(bar).toBeHidden()
  expect(requests()).toBe(1)
})
