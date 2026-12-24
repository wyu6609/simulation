import { defineConfig } from '@playwright/test'

const live = process.env.SIMULATION_URL
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  timeout: live ? 120_000 : 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: live || 'http://127.0.0.1:4187/',
    viewport: { width: 1152, height: 720 },
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  ...(!live && {
    webServer: {
      command: 'npm run preview -- --port 4187 --strictPort',
      url: 'http://127.0.0.1:4187/',
      timeout: 25_000,
    },
  }),
})
