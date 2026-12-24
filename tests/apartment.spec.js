import { test, expect } from '@playwright/test'

const destination = 'https://yuwilliam.com/'
const live = Boolean(process.env.SIMULATION_URL)
const errors = new WeakMap()

test.beforeEach(async ({ page, context }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page).push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.get(page).push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.get(page).push(r.status() + ' ' + r.url())
  })
  // Confirm the tab destination without pulling a second website into CI.
  if (!live) await context.route(destination, (route) => route.fulfill({ body: 'Portfolio' }))
  await page.goto('./')
  await expect(page.locator('#controls')).toBeVisible({ timeout: 25_000 })
  await expect(page.locator('#portfolio')).toHaveAttribute('href', destination)
  await expect(page.locator('#view')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

async function opensSite(page, action) {
  // Both controls open an isolated tab with noopener. Observe new tabs at the
  // context level so a cross-origin navigation needs no opener relationship.
  const [site] = await Promise.all([page.context().waitForEvent('page', { timeout: 30_000 }), action()])
  if (live) {
    await expect(site).toHaveURL('https://www.yuwilliam.com/', { timeout: 20_000 })
    await expect(site.getByRole('heading', { name: /William Yu/ })).toBeVisible({ timeout: 20_000 })
  } else {
    await expect(site).toHaveURL(destination)
  }
  await site.close()
}

// Read just the center patch at the next draw. A changing camera should replace
// the pixels there, independent of the title, HUD, blinking cats and water.
async function patch(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const canvas = document.querySelector('#view')
          const gl = canvas.getContext('webgl2')
          const w = 16,
            pixels = new Uint8Array(w * w * 4)
          gl.readPixels(
            Math.floor(canvas.width / 2),
            Math.floor(canvas.height / 2),
            w,
            w,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels,
          )
          resolve([...pixels.slice(0, 12)])
        }),
      ),
  )
}

test('the curved screen and the persistent link both open the portfolio', async ({ page }) => {
  await expect(page.locator('#pose')).toContainText('Stand up')
  await opensSite(page, () => page.mouse.click(460, 405))
  await page.keyboard.press('e')
  await expect(page.locator('#pose')).toContainText('Sit down')
  await opensSite(page, () => page.locator('#portfolio').click())
})

test('keyboard movement and drag change the scene, and sitting restores the desk', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#help').click()
  await expect(page.locator('#manual')).toBeVisible()
  await page.locator('#reduce').check()
  await page.keyboard.press('Escape')
  const home = await patch(page)
  expect(home[3]).toBe(255)
  await page.keyboard.press('e')
  await expect(page.locator('#move')).toBeVisible()
  const stand = await patch(page)
  expect(stand).not.toEqual(home)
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
  await page.keyboard.press('e')
  await expect(page.locator('#move')).toBeHidden()
  expect(await patch(page)).toEqual(home)
})

test('cat and screen have separate interaction targets, dragging the screen does not open it', async ({
  page,
}) => {
  await page.mouse.move(1005, 535)
  await expect(page.locator('#view')).toHaveClass(/action/)
  await page.mouse.click(1005, 535)
  await page.mouse.move(550, 370)
  await page.mouse.down()
  await page.mouse.move(290, 300, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('r')
  expect(page.context().pages()).toHaveLength(1)
  await expect(page.locator('#portfolio')).toBeVisible()
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('phone can open the screen, stand, walk with a joystick and sit', async ({ page }) => {
    const logo = await page.locator('.identity').boundingBox()
    const link = await page.locator('#portfolio').boundingBox()
    expect(logo.x + logo.width).toBeLessThan(link.x)
    await opensSite(page, () => page.touchscreen.tap(175, 422))
    await page.locator('#help').tap()
    await page.locator('#reduce').check()
    await page.getByRole('button', { name: 'Close controls' }).tap()
    await page.locator('#pose').tap()
    await expect(page.locator('#joy')).toBeVisible()
    const joy = await page.locator('#joy').boundingBox()
    const before = await patch(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const x = joy.x + joy.width / 2,
      y = joy.y + joy.height / 2
    await touch('touchStart', [{ x, y }])
    await touch('touchMove', [{ x, y: y - 35 }])
    try {
      await expect.poll(() => patch(page), { timeout: 8000 }).not.toEqual(before)
    } finally {
      await touch('touchEnd')
    }
    await page.locator('#pose').tap()
    await expect(page.locator('#joy')).toBeHidden()
    await expect(page.locator('#portfolio')).toBeVisible()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('#pose')).toBeInViewport()
    await expect(page.locator('#portfolio')).toBeInViewport()
  })
})
