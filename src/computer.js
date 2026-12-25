import * as THREE from 'three'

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
export function panelProjection(geometry, eye) {
  const positions = geometry.attributes.position
  const row = positions.count / 2
  const edge = []
  for (let i = 0; i < positions.count; i++) {
    const j = i < row ? i : row * 3 - i - 1
    const t = eye.z / (eye.z - positions.getZ(j))
    edge.push({
      x: eye.x + t * (positions.getX(j) - eye.x),
      y: eye.y + t * (positions.getY(j) - eye.y),
    })
  }
  const x = edge.map((p) => p.x),
    y = edge.map((p) => p.y)
  const left = Math.min(...x),
    top = Math.max(...y)
  const w = Math.max(...x) - left,
    h = top - Math.min(...y)
  return {
    width: WIDTH,
    height: HEIGHT,
    mask:
      'polygon(' +
      edge
        .map((p) => (((p.x - left) / w) * 100).toFixed(4) + '% ' + (((top - p.y) / h) * 100).toFixed(4) + '%')
        .join(',') +
      ')',
    matrix: new THREE.Matrix4().set(w / WIDTH, 0, 0, left, 0, -h / HEIGHT, 0, top, 0, 0, 1, 0, 0, 0, 0, 1),
  }
}

// Start navigating the single frame while the apartment loads. Its load
// event can precede the first draw on a slow device or a cached return.
export function loadPortfolio() {
  const frame = document.getElementById('desktopSite')
  const outer = document.getElementById('portfolio')
  const preview = import.meta.env.DEV && import.meta.env.VITE_DESK_SITE
  const siteOrigin = new URL(preview || outer.href).origin
  frame.inert = true
  if (preview) frame.allow = 'fullscreen; geolocation ' + siteOrigin
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }))
  frame.src = preview || outer.href
  return { frame, siteOrigin, loaded }
}

export function createComputer(screen, camera, view, sound, { frame, siteOrigin, loaded }) {
  const monitor = document.getElementById('monitor')
  const cursor = document.getElementById('screenCursor')
  const zoom = document.getElementById('zoom')
  const game = document.getElementById('game')
  // The live portfolio is cross-origin. Accept clicks only from this display.
  window.addEventListener('message', (event) => {
    if (event.origin !== siteOrigin || event.source !== frame.contentWindow || event.data !== 'simulation:click') return
    if (!monitor.hidden && !frame.inert) sound.click()
  })
  const perspective = supportsPerspective()
  let seated = false,
    zoomed = false,
    opened = false,
    ready = false,
    visited = false
  let introFrame, delayed, animation
  const eye = new THREE.Vector3()
  const lastEye = new THREE.Vector3(NaN, 0, 0)
  const css = new THREE.Matrix4()
  const last = new THREE.Matrix4()
  const viewport = new THREE.Matrix4()
  let projection
  const frustum = new THREE.Frustum()
  const vp = new THREE.Matrix4()
  const lastView = new THREE.Matrix4()
  let projected = false

  // The native page is never reconstructed or duplicated during navigation.
  // Hiding this exact iframe while standing preserves its current URL and scroll.
  loaded.then(() => {
    ready = true
    if (seated && opened) reveal()
  })
  function reveal() {
    clearTimeout(delayed)
    visited = true
    monitor.classList.remove('waiting', 'slow')
    monitor.classList.add('online')
    cursor.hidden = true
    frame.inert = false
    frame.tabIndex = 0
  }
  function open() {
    if (!seated || opened) return
    opened = true
    cancelAnimationFrame(introFrame)
    animation?.cancel()
    cursor.hidden = true
    if (ready) reveal()
    else {
      monitor.classList.add('waiting')
      delayed = setTimeout(() => {
        monitor.classList.add('slow')
        monitor.querySelector('.opening').textContent = 'Still loading. Open yuwilliam.com from the top of the screen.'
      }, 9000)
    }
  }
  function stand() {
    // Hiding an iframe doesn't suspend its nested YouTube player. Leave
    // the portfolio mounted and let it pause the active player itself.
    frame.contentWindow?.postMessage('simulation:stand', siteOrigin)
    seated = false
    projected = false
    cancelAnimationFrame(introFrame)
    clearTimeout(delayed)
    animation?.cancel()
    cursor.hidden = true
    setZoom(false)
    monitor.hidden = true
    zoom.hidden = true
    frame.inert = true
    frame.tabIndex = -1
  }
  function sit() {
    seated = true
    zoom.hidden = false
    opened = false
    // The desktop launcher belongs to the first visit. Keep the current
    // project visible and interactive on the first frame back at the desk.
    if (visited) return open()
    monitor.classList.remove('online', 'waiting', 'slow')
    monitor.querySelector('.opening').textContent = 'Opening portfolio…'
    frame.inert = true
    frame.tabIndex = -1
    // The one-time cursor click is independent of the walking camera.
    // Still honor a visitor's explicit system-wide accessibility preference.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return open()
    // Let the first WebGL draw finish compiling shaders before starting
    // the cursor. Startup time must not consume the click animation.
    introFrame = requestAnimationFrame(playIntro)
  }
  function playIntro() {
    cursor.hidden = false
    // Animate in the local browser window so the click stays on its target.
    animation = cursor.animate(
      [
        { transform: 'translate(1010px,184px)', opacity: 0, offset: 0 },
        { transform: 'translate(1010px,184px)', opacity: 1, offset: 0.2 },
        { transform: 'translate(810px,271px)', offset: 0.4 },
        { transform: 'translate(457px,418px)', offset: 0.63 },
        { transform: 'translate(386px,448px)', offset: 0.76 },
        { transform: 'translate(386px,448px) scale(.76)', offset: 0.84 },
        { transform: 'translate(386px,448px)', opacity: 1, offset: 0.94 },
        { transform: 'translate(386px,448px)', opacity: 0, offset: 1 },
      ],
      { duration: 2250, fill: 'both', easing: 'ease-in-out' },
    )
    animation.onfinish = open
  }
  function setZoom(on) {
    if (on) open()
    projected = false
    zoomed = on
    monitor.classList.toggle('zoomed', on)
    game.classList.toggle('reading', on)
    zoom.setAttribute('aria-pressed', String(on))
    zoom.querySelector('span').textContent = on ? 'Back to desk' : 'Read portfolio'
    if (on) monitor.hidden = false
    view.inert = on
    const focusTarget = on ? zoom : view
    focusTarget.focus({ preventScroll: true })
  }
  function toggleZoom() {
    if (seated) setZoom(!zoomed)
  }
  zoom.addEventListener('click', toggleZoom)
  // Close the reader before the document handles the fullscreen shortcut.
  window.addEventListener('keydown', (event) => {
    if (!zoomed || event.key !== 'Escape' || event.repeat || document.getElementById('manual').open) return
    event.stopPropagation()
    event.preventDefault()
    setZoom(false)
  }, true)

  function project(width, height) {
    if (!seated || zoomed) return
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // The monitor is stationary. Reuse its last CSS projection while the
    // user browses, without forcing layout reads on every animation frame.
    const w = width / 2, h = height / 2
    if (projected && lastView.equals(vp) && viewport.elements[0] === w && viewport.elements[5] === -h) return
    projected = true
    lastView.copy(vp)
    viewport.set(w, 0, 0, w, 0, -h, 0, h, 0, 0, 1, 0, 0, 0, 0, 1)
    frustum.setFromProjectionMatrix(vp)
    const hidden = !frustum.intersectsObject(screen)
    if (monitor.hidden !== hidden) monitor.hidden = hidden
    if (monitor.hidden) return

    eye.copy(camera.position)
    screen.worldToLocal(eye)
    if (!projection || !eye.equals(lastEye)) {
      projection = panelProjection(screen.geometry, eye)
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
    stand,
    open,
    toggleZoom,
    project,
    get zoomed() {
      return zoomed
    },
  }
}
