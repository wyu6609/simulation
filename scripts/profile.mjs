// A dev-only, deterministic render workload. No telemetry or instrumentation
// is included in the shipped app. Use the same Chromium build for both runs.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { resolve } from 'node:path'
import { realpathSync } from 'node:fs'

const gpu = process.env.PROFILE_GPU === '1'

const root = resolve(process.argv[2] || '.')
const server = await createServer({
  root, logLevel: 'error',
  server: {
    host: '127.0.0.1', port: 4198, hmr: false, open: false,
    fs: { allow: [root, realpathSync(resolve(root, 'node_modules'))] },
  },
  plugins: [{
    name: 'render-workload',
    transform(code, id) {
      if (!id.endsWith('/src/main.js')) return
      return code
        // Scene construction allocates UUIDs. Seed roaming independently
        // so adding a mesh cannot change which route Loki takes.
        .replace('createCats(scene, Math.random,', 'createCats(scene, () => 0.35,')
        .replace('renderer.setAnimationLoop(draw)', `
        renderer.info.autoReset = false
        let now = performance.now()
        window.measure = {
          game, scene, renderer,
          step(ms) { renderer.info.reset(); draw(now += ms) }
        }
      `)
    },
  }],
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  channel: gpu && !process.env.CHROMIUM_PATH ? 'chrome' : undefined,
  args: gpu ? [] : ['--enable-unsafe-swiftshader'],
})
const views = {
  desk: null,
  lounge: [0.76, 2.02, 2.12, -0.26],
  kitchen: [-1.4, 4.35, Math.PI - 0.32, -0.19],
  refrigerator: [-2.824, 5.59, Math.PI, -0.15],
  window: [-1.48, 0.74, 0.2, -0.18],
  bedroom: [4.25, 2.9, -1.14, -0.16],
  vanity: [6.12, 5.87, -Math.PI / 2, 0],
}
try {
  for (const device of ['phone', 'desktop']) {
    const phone = device === 'phone'
    const page = await browser.newPage({
      isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1,
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    })
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.route('https://api.open-meteo.com/**', route => route.fulfill({
      json: { current: { weather_code: 0, cloud_cover: 15, temperature_2m: 60 } },
    }))
    await page.route('https://www.yuwilliam.com/**', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Profile</title>',
    }))
    await page.clock.setFixedTime(new Date('2026-04-01T16:00:00Z'))
    await page.addInitScript(() => {
      let seed = 83410
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
      localStorage.setItem('simulation:sound', 'off')
    })
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => window.measure, null, { timeout: 45000 })
    for (const [name, pose] of Object.entries(views)) {
      if (name === 'lounge') await page.keyboard.press('f')
      const report = await page.evaluate(async ({ pose, detail, gpu }) => {
        const { game, renderer, scene, step } = window.measure
        if (pose) {
          const [x, z, yaw, pitch] = pose
          Object.assign(game.state.player, { x, z, yaw, pitch, y: 1.62 })
        }
        for (let i = 0; i < 3; i++) step(1000 / 60)
        const draws = []
        const restore = []
        if (detail) scene.traverse(o => {
          if (!o.geometry) return
          const previous = o.onBeforeRender
          restore.push(() => { o.onBeforeRender = previous })
          o.onBeforeRender = function (...args) {
            previous.apply(this, args)
            const g = o.geometry
            const tris = Math.min(g.drawRange.count, (g.index || g.attributes.position).count - g.drawRange.start) / 3 * (o.count ?? 1)
            draws.push([o.name || o.parent?.name || o.material.type, tris])
            o.onBeforeRender = previous
          }
        })
        const samples = []
        for (let i = 0; i < 6; i++) {
          step(1000 / 60)
          const { calls, triangles } = renderer.info.render
          samples.push([calls, triangles])
        }
        for (const undo of restore) undo()
        // GPU timestamps cover all passes. Poll asynchronously so collecting
        // a result does not force a synchronous GPU readback for every frame.
        let gpuMs
        if (gpu) {
          const gl = renderer.getContext()
          const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
          if (!ext) throw Error('GPU timing extension unavailable')
          const queries = []
          gl.getParameter(ext.GPU_DISJOINT_EXT)
          for (let i = 0; i < 36; i++) {
            const q = gl.createQuery()
            gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
            step(1000 / 60)
            gl.endQuery(ext.TIME_ELAPSED_EXT)
            queries.push(q)
          }
          gl.flush()
          const start = performance.now()
          while (!gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE)) {
            if (performance.now() - start > 10000) throw Error('GPU query timeout')
            await new Promise(resolve => setTimeout(resolve, 10))
          }
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint timer, repeat the run')
          const timings = queries.map(q => {
            const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(q)
            return ms
          }).sort((a, b) => a - b)
          gpuMs = { median: timings[18], p90: timings[32] }
        }
        const mean = i => Math.round(samples.reduce((sum, s) => sum + s[i], 0) / samples.length)
        return {
          calls: mean(0), triangles: mean(1), gpuMs,
          buffer: [renderer.domElement.width, renderer.domElement.height],
          top: detail ? draws.sort((a, b) => b[1] - a[1]).slice(0, 18) : undefined,
        }
      }, { pose, detail: !!process.env.PROFILE_DETAIL, gpu })
      console.log(JSON.stringify({ device, name, ...report }))
      if (process.env.PROFILE_SHOTS) await page.screenshot({ path: process.env.PROFILE_SHOTS + '-' + device + '-' + name + '.png', scale: 'css' })
    }
    if (errors.length) throw Error(errors.join('\n'))
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
