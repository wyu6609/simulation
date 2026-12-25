import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const base = new URL('https://wyu6609.github.io/simulation/')
function asset(path) {
  const url = new URL(path, base)
  assert.ok(url.href.startsWith(base.href), 'Assets must resolve under the Pages project path')
  return readFileSync(new URL('../public/' + url.href.slice(base.href.length), import.meta.url))
}
function checkPng(path, size) {
  const png = asset(path)
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), size)
}
const links = Array.from(html.matchAll(/<link\s+[^>]+>/g), ([tag]) =>
  Object.fromEntries(Array.from(tag.matchAll(/([a-z]+)="([^"]+)"/g), m => [m[1], m[2]])))
const meta = new Map(Array.from(html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]+)"/g), m => [m[1], m[2]]))

test('desktop and mobile favicons resolve under /simulation/ and match their declared sizes', () => {
  const icons = links.filter(l => l.rel === 'icon')
  assert.ok(asset(icons.find(l => l.type === 'image/svg+xml').href).includes('<svg'))
  const ico = asset(icons.find(l => l.type === 'image/x-icon').href)
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 3)
  for (const size of [16, 32, 48, 96, 192]) {
    const icon = icons.find(l => l.sizes === size + 'x' + size && l.type === 'image/png')
    checkPng(icon.href, icon.sizes)
  }
  const apple = links.find(l => l.rel === 'apple-touch-icon')
  checkPng(apple.href, '180x180')
  const manifest = JSON.parse(asset(links.find(l => l.rel === 'manifest').href))
  for (const path of [manifest.scope, manifest.start_url, manifest.id]) assert.equal(new URL(path, base).href, base.href)
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'))
  for (const icon of manifest.icons) checkPng(icon.src, icon.sizes)
})

test('share crawlers can find the same absolute preview without running the simulation', () => {
  assert.equal(meta.get('og:url'), base.href)
  const image = meta.get('og:image')
  assert.ok(image.startsWith(base.href))
  assert.equal(meta.get('twitter:image'), image)
  assert.equal(meta.get('og:image:width') + 'x' + meta.get('og:image:height'), '1200x630')
  checkPng(image, '1200x630')
})
