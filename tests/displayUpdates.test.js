import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three'
import { createClock } from '../src/clock.js'
import { bindDisplayClock } from '../src/displays.js'
import { panelProjection } from '../src/computer.js'

test('unseen display clocks coalesce changes and refresh on the first visible pass', () => {
  const clock = createClock(), updates = []
  const material = new MeshBasicMaterial()
  const face = bindDisplayClock(material, clock, time => updates.push(time))
  clock.update(Date.parse('2026-06-01T15:01Z'))
  clock.update(Date.parse('2026-06-01T15:02Z'))
  assert.deepEqual(updates, [])
  material.onBeforeRender()
  material.onBeforeRender()
  assert.deepEqual(updates, ['11:02 AM'])
  // New fonts can make a repaint necessary within the same minute.
  face.invalidate()
  assert.equal(updates.length, 1)
  material.onBeforeRender()
  assert.deepEqual(updates, ['11:02 AM', '11:02 AM'])
})

test('the moving eye reuses screen projection buffers without changing curved edge alignment', () => {
  const screen = new PlaneGeometry(.898, .374, 48)
  const p = screen.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 1.8 * (1 - Math.cos(p.getX(i) / 1.8)))
  const eye = new Vector3(0, .115, .78)
  const cache = panelProjection(screen, eye)
  const { x, y, matrix, edge, mask } = cache
  eye.set(.12, .15, .84)
  const first = panelProjection(screen, eye)
  const changed = panelProjection(screen, eye, cache)
  assert.notEqual(mask, changed.mask)
  assert.equal(changed.mask, first.mask)
  assert.deepEqual(changed.matrix, first.matrix)
  assert.equal(changed.edge, edge)
  assert.equal(changed.x, x)
  assert.equal(changed.y, y)
  assert.equal(changed.matrix, matrix)
})
