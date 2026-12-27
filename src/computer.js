import * as THREE from 'three'
import { setLeafInert } from './uiCompat.js'
import { phoneDisplay } from './player/smartphone.js'

const WIDTH = 1440
const HEIGHT = 600

// Some WebKit compositors parse matrix3d but flatten the perspective divide.
// Measure a projected 100px edge once instead of guessing from a user agent.
function supportsPerspective() {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;height:100px;transform-origin:0 0;' +
    'transform:matrix3d(1,0,0,0,0,1,0,0.01,0,0,1,0,0,0,0,1)'
  document.body.append(probe)
  const height = probe.getBoundingClientRect().height
  probe.remove()
  return Math.abs(height - 50) < 1
}

// Fit a parallelogram inside the projected glass when only 2D transformations
// are available. Use the most distant corner to keep both edges on the panel.
function flatten(m, { width, height }) {
  const u = width / 2
  const v = height / 2
  const depth = m[15] + m[3] * u + m[7] * v
  if (depth <= 0) return 'scale(0)'
  const far = depth + Math.abs(m[3] * u) + Math.abs(m[7] * v)
  const x = (m[12] + m[0] * u + m[4] * v) / depth
  const y = (m[13] + m[1] * u + m[5] * v) / depth
  const a = (m[0] - x * m[3]) / far
  const b = (m[1] - y * m[3]) / far
  const c = (m[4] - x * m[7]) / far
  let d = (m[5] - y * m[7]) / far
  let top = y - b * u - d * v
  // When looking straight at the monitor we can fit the entire vertical span.
  if (Math.abs(m[3]) < 1e-10 && m[15] > 0 && m[15] + m[7] * height > 0) {
    top = m[13] / m[15]
    d = ((m[13] + m[5] * height) / (m[15] + m[7] * height) - top) / height
  }
  return 'matrix(' + [a, b, c, d, x - a * u - c * v, top].join(',') + ')'
}

// Project every edge vertex of the curved panel from the seated eye onto the
// panel's tangent plane. A single browser frame keeps normal links, scrolling,
// forms, selection, accessibility and keyboard focus, even when the user turns.
export function panelProjection(geometry, eye, cache, compact = false) {
  const positions = geometry.attributes.position
  const row = positions.count / 2
  // A chair swivel changes the eye on every frame. Reuse one set of
  // coordinates instead of allocating two objects per curved screen edge.
  const result = cache ?? {
    width: WIDTH, height: HEIGHT, matrix: new THREE.Matrix4(),
    x: new Float64Array(positions.count), y: new Float64Array(positions.count),
    edge: new Array(positions.count), yLabel: new Array(positions.count),
  }
  const { x, y, edge, yLabel } = result
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity
  for (let i = 0; i < positions.count; i++) {
    const j = i < row ? i : row * 3 - i - 1
    const t = eye.z / (eye.z - positions.getZ(j))
    x[i] = eye.x + t * (positions.getX(j) - eye.x)
    y[i] = eye.y + t * (positions.getY(j) - eye.y)
    left = Math.min(left, x[i])
    right = Math.max(right, x[i])
    top = Math.max(top, y[i])
    bottom = Math.min(bottom, y[i])
  }
  const w = right - left, h = top - bottom
  // The mobile mask can follow the same glass with twelve chords per
  // edge. Keep every vertex for the fit and hit-test transform.
  const stride = compact && row === 49 ? 4 : 1
  const count = 2 * Math.ceil(row / stride)
  // On this cylindrical panel the rims share X and mirrored columns
  // share Y. Reuse decimal strings only for exact matches, even when a
  // future panel has asymmetric curvature. The lower rim winds backwards.
  for (let i = 0, k = 0; i < row; i += stride, k++) {
    const j = positions.count - 1 - i
    const upper = row - 1 - i, lower = row + i
    const xTop = (((x[i] - left) / w) * 100).toFixed(4) + '% '
    const xBottom = x[j] === x[i] ? xTop : (((x[j] - left) / w) * 100).toFixed(4) + '% '
    yLabel[i] = i > upper && y[i] === y[upper] ? yLabel[upper] : (((top - y[i]) / h) * 100).toFixed(4) + '%'
    yLabel[j] = j < lower && y[j] === y[lower] ? yLabel[lower] : (((top - y[j]) / h) * 100).toFixed(4) + '%'
    edge[k] = xTop + yLabel[i]
    edge[count-1-k] = xBottom + yLabel[j]
  }
  edge.length = count
  result.compact = compact
  result.mask = 'polygon(' + edge.join(',') + ')'
  result.matrix.set(w / WIDTH, 0, 0, left, 0, -h / HEIGHT, 0, top, 0, 0, 1, 0, 0, 0, 0, 1)
  return result
}

// Only the unobstructed, resting mobile desk benefits from this sharp
// layer. Borrow the exact existing CanvasTexture source (no second paint,
// texture, scene pass or larger game buffer). The 3D screen still renders
// for movement, fallback browsers, reflections and emitted room light.
function createDeskLockScreen(screen, camera, toScreen, perspective, touch) {
  if (!touch || !perspective || !globalThis.CSS?.supports('clip-path', 'polygon(0% 0%,100% 0%,100% 100%,0% 100%)')) return null
  const layer = document.getElementById('deskLockScreen')
  const map = screen.material.map, canvas = map?.image
  if (!layer || !(canvas instanceof HTMLCanvasElement)) return null
  const vp = new THREE.Matrix4(), lastCamera = new THREE.Matrix4(), lastProjection = new THREE.Matrix4()
  const viewport = new THREE.Matrix4(), css = new THREE.Matrix4()
  const frustum = new THREE.Frustum(), eye = new THREE.Vector3(), lastEye = new THREE.Vector3(NaN,0,0)
  let projection, projected = false, lastWidth = 0, lastHeight = 0
  function hide() { if (!layer.hidden) layer.hidden = true }
  function project(width, height, eligible) {
    // CanvasTexture starts at version 1; the first finished artwork
    // increments it. Never show a blank canvas over the 3D monitor.
    if (!eligible || map.version < 2 || !screen.visible || !screen.parent.visible) return hide()
    if (projected && lastCamera.equals(camera.matrixWorldInverse) && lastProjection.equals(camera.projectionMatrix) &&
        width === lastWidth && height === lastHeight) {
      if (layer.hidden) layer.hidden = false
      return
    }
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    eye.copy(camera.position).applyMatrix4(toScreen)
    frustum.setFromProjectionMatrix(vp)
    if (eye.z < .55 || !frustum.intersectsObject(screen)) return hide()
    if (!projection || !eye.equals(lastEye)) {
      projection = panelProjection(screen.geometry, eye, projection, true)
      layer.style.clipPath = projection.mask
      lastEye.copy(eye)
    }
    const w = width / 2, h = height / 2
    viewport.set(w,0,0,w,0,-h,0,h,0,0,1,0,0,0,0,1)
    css.multiplyMatrices(viewport,vp).multiply(screen.matrixWorld).multiply(projection.matrix)
    const m = css.elements
    m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0
    m[10] = 1
    layer.style.transform = 'matrix3d(' + m.join(',') + ')'
    if (canvas.parentNode !== layer) layer.append(canvas)
    lastCamera.copy(camera.matrixWorldInverse)
    lastProjection.copy(camera.projectionMatrix)
    lastWidth = width
    lastHeight = height
    projected = true
    if (layer.hidden) layer.hidden = false
  }
  return { project, hide }
}

export function createComputer(screen, camera, view, sound, phoneScreen, touch = false) {
  const frame = document.getElementById('desktopSite')
  const outer = document.getElementById('portfolio')
  const preview = (import.meta.env.DEV || location.hostname === '127.0.0.1') && import.meta.env.VITE_DESK_SITE
  const siteOrigin = new URL(preview || outer.href).origin
  setLeafInert(frame,true)
  if (preview) frame.allow = 'fullscreen; geolocation ' + siteOrigin
  const monitor = document.getElementById('monitor')
  const zoom = document.getElementById('zoom')
  const game = document.getElementById('game')
  // Only the visible portfolio frame can signal interactions. Exit requests
  // also require focus, so a stale message cannot close another view.
  let requestExit, lockDesk
  window.addEventListener('message', (event) => {
    if (event.origin !== siteOrigin || event.source !== frame.contentWindow ||
        monitor.hidden || frame.hasAttribute('inert')) return
    if (event.data === 'simulation:click') sound.click()
    if (document.activeElement !== frame) return
    if (event.data === 'simulation:escape') requestExit?.()
    if (event.data === 'simulation:zoom') toggleZoom()
  })
  const perspective = supportsPerspective()
  let seated = false,
    phone = false,
    onFoot = false,
    zoomed = false,
    opened = false,
    ready = false,
    deskFocused = false
  let delayed
  // The primary screen is bolted to the desk. Its local transform stays
  // fixed even as the chair turns or the browser changes orientation.
  screen.updateWorldMatrix(true, false)
  const toScreen = screen.matrixWorld.clone().invert()
  const lockScreen = createDeskLockScreen(screen, camera, toScreen, perspective, touch)
  const eye = new THREE.Vector3()
  const lastEye = new THREE.Vector3(NaN, 0, 0)
  const css = new THREE.Matrix4()
  const last = new THREE.Matrix4()
  const viewport = new THREE.Matrix4()
  let projection
  const frustum = new THREE.Frustum()
  const vp = new THREE.Matrix4()
  const lastView = new THREE.Matrix4()
  const lastPhone = new THREE.Matrix4()
  const mobilePlane = new THREE.Matrix4().set(
    phoneDisplay.width/phoneDisplay.pixelsX,0,0,-phoneDisplay.width/2,
    0,-phoneDisplay.height/phoneDisplay.pixelsY,0,phoneDisplay.height/2,
    0,0,1,0,0,0,0,1)
  const mobileProjection = {width:phoneDisplay.pixelsX,height:phoneDisplay.pixelsY}
  let projected = false
  const active = () => seated || phone || onFoot
  function frameInput() {
    const enabled = ready && active() && opened
    setLeafInert(frame,!enabled)
    frame.tabIndex = enabled ? 0 : -1
  }

  // A late response must not reopen a display the visitor already closed.
  function loaded() {
    ready = true
    if (opened) reveal()
  }
  function reveal() {
    if (seated && !deskFocused && !zoomed) return
    clearTimeout(delayed)
    monitor.classList.remove('waiting', 'slow')
    monitor.classList.add('online')
    frameInput()
  }
  function open() {
    if (!active() || opened) return
    opened = true
    lockScreen?.hide()
    if (seated) {
      deskFocused = false
      lockDesk()
      game.classList.add('desk-locked')
    }
    if (ready) {
      if (seated && !deskFocused) monitor.classList.add('waiting')
      return reveal()
    }
    // Only the first explicit monitor, phone or reader action starts a
    // navigation. Keep this iframe alive to preserve history and scroll.
    if (!frame.hasAttribute('src')) {
      frame.addEventListener('load', loaded, { once: true })
      frame.src = preview || outer.href
    }
    // The cross-origin frame exposes completion, not byte progress.
    monitor.classList.add('waiting')
    delayed = setTimeout(() => monitor.classList.add('slow'), 9000)
  }
  // Keep the iframe and its scroll position, but stop media, projection
  // and input. Dismissing the desktop does not change the player's pose.
  function sleep() {
    if (ready && opened) frame.contentWindow?.postMessage('simulation:stand', siteOrigin)
    opened = deskFocused = false
    lockScreen?.hide()
    clearTimeout(delayed)
    setZoom(false)
    game.classList.remove('desk-locked')
    monitor.classList.remove('phone-mode', 'online', 'waiting', 'slow')
    monitor.hidden = true
    frameInput()
  }
  function stand() {
    seated = phone = onFoot = false
    sleep()
    zoom.hidden = true
  }
  function sit() {
    // The phone borrows this element and replaces the desktop clip mask.
    // Recompute it on wake, including when the camera hasn't moved.
    projection = undefined
    seated = true
    zoom.hidden = false
  }
  function readOnFoot() {
    if (active()) return
    onFoot = true
    zoom.hidden = false
    setZoom(true)
  }
  function showPhone() {
    stand()
    phone = true
    monitor.style.clipPath = 'inset(0 round 28px)'
    monitor.classList.add('phone-mode')
    zoom.hidden = false
    zoom.querySelector('span').textContent = 'Enlarge'
    open()
  }
  function setZoom(on) {
    if (on) open()
    projected = false
    zoomed = on
    if (on && ready && opened) reveal()
    monitor.classList.toggle('zoomed', on)
    game.classList.toggle('reading', on)
    game.classList.toggle('phone-reading', on && phone)
    zoom.setAttribute('aria-pressed', String(on))
    zoom.querySelector('span').textContent = onFoot ? 'Resume walking'
      : on ? (phone ? 'Back to phone' : 'Back to desk') : (phone ? 'Enlarge' : 'Read portfolio')
    if (on) monitor.hidden = false
    if (on) {
      zoom.focus({ preventScroll: true })
      setLeafInert(view,true)
    } else {
      setLeafInert(view,false)
      view.focus({ preventScroll: true })
    }
  }
  function toggleZoom() {
    if (onFoot) return requestExit?.()
    if (active()) setZoom(!zoomed)
  }
  zoom.addEventListener('click', toggleZoom)

  function project(width, height, compact = false, deskSettled = true, sharpLock = false) {
    lockScreen?.project(width, height, sharpLock && seated && !opened && !zoomed && deskSettled)
    if (!opened || zoomed) return
    // Do not enable iframe interaction until its moving projection settles.
    if (seated && deskSettled && !deskFocused) {
      deskFocused = true
      if (ready) reveal()
    }
    if (phone) {
      // The hand and glass move together. Project the same iframe at a
      // genuine mobile viewport, without a texture capture or second site.
      if (!phoneScreen?.parent.visible || !phoneScreen.parent.parent.visible) {
        monitor.hidden = true
        return
      }
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      const w = width/2, h = height/2
      if (projected && lastView.equals(vp) && lastPhone.equals(phoneScreen.matrixWorld) &&
        viewport.elements[0]===w && viewport.elements[5]===-h) return
      projected = true
      lastView.copy(vp)
      lastPhone.copy(phoneScreen.matrixWorld)
      viewport.set(w,0,0,w,0,-h,0,h,0,0,1,0,0,0,0,1)
      frustum.setFromProjectionMatrix(vp)
      monitor.hidden = !frustum.intersectsObject(phoneScreen)
      if (monitor.hidden) return
      css.multiplyMatrices(viewport,vp).multiply(phoneScreen.matrixWorld).multiply(mobilePlane)
      const m = css.elements
      m[2]=m[6]=0
      m[8]=m[9]=m[11]=m[14]=0
      m[10]=1
      if (!last.equals(css)) {
        last.copy(css)
        monitor.style.transform = perspective ? 'matrix3d('+m.join(',')+')' : flatten(m,mobileProjection)
      }
      return
    }
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // The monitor is stationary. Reuse its last CSS projection while the
    // user browses, without forcing layout reads on every animation frame.
    const w = width / 2, h = height / 2
    if (projected && projection?.compact === compact && lastView.equals(vp) && viewport.elements[0] === w && viewport.elements[5] === -h) return
    projected = true
    lastView.copy(vp)
    viewport.set(w, 0, 0, w, 0, -h, 0, h, 0, 0, 1, 0, 0, 0, 0, 1)
    frustum.setFromProjectionMatrix(vp)
    const hidden = !frustum.intersectsObject(screen)
    if (monitor.hidden !== hidden) monitor.hidden = hidden
    if (monitor.hidden) return

    eye.copy(camera.position).applyMatrix4(toScreen)
    if (projection?.compact !== compact || !eye.equals(lastEye)) {
      projection = panelProjection(screen.geometry, eye, projection, compact)
      monitor.style.clipPath = projection.mask
      lastEye.copy(eye)
    }
    css.multiplyMatrices(viewport, vp).multiply(screen.matrixWorld).multiply(projection.matrix)
    // Preserve the perspective divide for hit testing. The DOM plane itself
    // has no thickness and stays below the game controls in the stacking order.
    const m = css.elements
    m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0
    m[10] = 1
    if (!last.equals(css)) {
      monitor.style.transform = perspective ? 'matrix3d(' + m.join(',') + ')' : flatten(m, projection)
      last.copy(css)
    }
  }
  return {
    sit,
    sleep,
    stand,
    showPhone,
    readOnFoot,
    onWake(handler) { lockDesk = handler },
    get sleepingDesk() { return seated && !opened },
    get readingDesk() { return seated && opened },
    get readingOnFoot() { return onFoot },
    phoneModel: phoneScreen?.parent,
    onExit(handler) { requestExit = handler },
    open,
    toggleZoom,
    project,
    hideLockScreen() { lockScreen?.hide() },
    get zoomed() {
      return zoomed
    },
  }
}
