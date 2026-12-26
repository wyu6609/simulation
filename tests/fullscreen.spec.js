import { test, expect } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(()=>localStorage.setItem('simulation:intro:v1','seen'))
  if (!process.env.SIMULATION_URL) {
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({ json: { current: { weather_code: 63, temperature_2m: 56, cloud_cover: 100 } } }),
    )
    await page.route('https://www.yuwilliam.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>William Yu</h1>' }),
    )
  }
  await page.goto(process.env.SIMULATION_URL || './', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#fullscreen')).toBeVisible({ timeout: 25_000 })
})

test('desktop fullscreen stays in sync with Escape and the controls dialog', async ({ page }) => {
  const button = page.locator('#fullscreen')
  await expect(button).toHaveAccessibleName('Enter fullscreen')
  await button.click()
  await expect(button).toHaveAccessibleName('Exit fullscreen')
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await page.locator('#help').click()
  await page.locator('#full').click()
  await expect(page.locator('#manual')).toBeHidden()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
})

test.describe('touch fullscreen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('landscape unlocks on exit and handles denied rotation and missing fullscreen', async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const button = page.locator('#fullscreen')
    const hint = page.locator('#fullscreenHint')
    // Headless Chromium has no physical orientation sensor. Keep native fullscreen
    // and observe the lock request and release independently of OS rotation.
    await page.evaluate(() => {
      window.rotationCalls = []
      screen.orientation.lock = async (mode) => window.rotationCalls.push(mode)
      screen.orientation.unlock = () => window.rotationCalls.push('unlock')
    })
    await expect(button).toHaveAccessibleName('Enter landscape fullscreen')
    await button.tap()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => page.evaluate(() => window.rotationCalls)).toEqual(['landscape'])
    await page.evaluate(() => document.exitFullscreen())
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(await page.evaluate(() => window.rotationCalls)).toEqual(['landscape', 'unlock'])

    await page.evaluate(() => {
      screen.orientation.lock = async () => {
        throw new DOMException('Orientation denied', 'NotAllowedError')
      }
    })
    await page.locator('#help').tap()
    await page.locator('#landscape').tap()
    await expect(hint).toContainText('Rotate your device')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await button.tap()
    await expect(button).toHaveAttribute('aria-pressed', 'false')

    await page.evaluate(() => {
      document.documentElement.requestFullscreen = undefined
      document.documentElement.webkitRequestFullscreen = undefined
    })
    await button.tap()
    await expect(hint).toContainText('Fullscreen unavailable')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(errors).toEqual([])
  })
})
