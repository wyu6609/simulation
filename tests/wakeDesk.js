import { expect } from '@playwright/test'

// Each return to the desk starts asleep, even with a previously loaded iframe.
export async function wakeDesk(page, ready = { timeout:45_000 }) {
  await expect(page.locator('#loading')).toBeHidden(ready)
  await expect(page.locator('#pose')).toContainText('Stand up',ready)
  await expect(page.locator('#monitor')).toBeHidden(ready)
  await page.locator('#view').press('Enter')
  await expect(page.locator('#monitor.online')).toBeVisible(ready)
}
