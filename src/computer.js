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

// A close view sees only a section of the ultrawide. Fit a responsive
// browser window inside that section, leaving the rest of the glass as
// wallpaper. The edges curve toward the eye, so the middle is the limit
// for a rectangular window that never clips the site's header or footer.
function windowProjection(geometry, eye, span, pixels) {
  const p = geometry.attributes.position
  const edge = (eye.z * Math.abs(p.getX(0))) / (eye.z - p.getZ(0))
  const w = Math.min(2 * edge, span * 0.945)
  const h = geometry.parameters.height
  // Landscape browser bars can leave very little screen height. Size the
  // site from the visible glass so a short viewport doesn't shrink desktop text.
  const projected = (pixels * w) / span
  const width = Math.max(360, Math.round(projected * (w / h >= 1.85 ? 1.4 : 1.16)))
  const height = Math.round((width * h) / w)
  return {
    width,
    height,
    mask: 'none',
    matrix: new THREE.Matrix4().set(w / width, 0, 0, -w / 2, 0, -h / height, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1),
  }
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

export function createComputer(screen, camera, view) {
  const monitor = document.getElementById('monitor')
  const frame = document.getElementById('desktopSite')
  const cursor = document.getElementById('screenCursor')
  const zoom = document.getElementById('zoom')
  const controls = document.getElementById('controls')
  const outer = document.getElementById('portfolio')
  const desktop = screen.material
  const perspective = supportsPerspective()
  const wallpaper = new THREE.MeshBasicMaterial({ color: 0x151930 })
  let visibleSpan = null
  let seated = false,
    zoomed = false,
    opened = false,
    ready = false
  let timer, delayed, animation
  const eye = new THREE.Vector3()
  const lastEye = new THREE.Vector3(NaN, 0, 0)
  const css = new THREE.Matrix4()
  const last = new THREE.Matrix4()
  const viewport = new THREE.Matrix4()
  let projection
  const frustum = new THREE.Frustum()
  const vp = new THREE.Matrix4()

  // The native page is never reconstructed or duplicated during navigation.
  // Hiding this exact iframe while standing preserves its current URL and scroll.
  frame.addEventListener('load', () => {
    ready = true
    monitor.classList.remove('slow')
    if (opened) reveal()
  })
  frame.src = outer.href
  function reveal() {
    clearTimeout(delayed)
    monitor.classList.add('online')
    cursor.hidden = true
    frame.inert = false
    frame.tabIndex = 0
  }
  function open() {
    if (!seated || opened) return
    opened = true
    clearTimeout(timer)
    animation?.cancel()
    cursor.hidden = true
    if (ready) reveal()
    else {
      monitor.classList.add('waiting')
      delayed = setTimeout(() => {
        monitor.classList.add('slow')
        monitor.querySelector('.opening').textContent = 'Taking longer than expected. Use Visit yuwilliam.com.'
      }, 9000)
    }
  }
  function stand() {
    seated = false
    screen.material = desktop
    clearTimeout(timer)
    clearTimeout(delayed)
    animation?.cancel()
    setZoom(false)
    monitor.hidden = true
    zoom.hidden = true
    frame.inert = true
    frame.tabIndex = -1
  }
  function sit(reduced) {
    seated = true
    screen.material = visibleSpan ? wallpaper : desktop
    zoom.hidden = false
    opened = false
    monitor.classList.remove('online', 'waiting', 'slow')
    monitor.querySelector('.opening').textContent = 'Opening portfolio…'
    frame.inert = true
    frame.tabIndex = -1
    if (reduced) return open()
    cursor.hidden = false
    // Animate in the local browser window so the click stays on its target.
    animation = cursor.animate(
      visibleSpan
        ? [
            { left: '76%', top: '23%', opacity: 0, offset: 0 },
            { left: '76%', top: '23%', opacity: 1, offset: 0.2 },
            { left: '52%', top: '58%', offset: 0.48 },
            { left: '49%', top: '78%', offset: 0.76 },
            { left: '49%', top: '78%', transform: 'scale(.76)', offset: 0.84 },
            { left: '49%', top: '78%', opacity: 1, offset: 0.94 },
            { left: '49%', top: '78%', opacity: 0, offset: 1 },
          ]
        : [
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
    timer = setTimeout(open, 2250)
  }
  function setZoom(on) {
    if (on) open()
    zoomed = on
    monitor.classList.toggle('zoomed', on)
    controls.classList.toggle('zoomed', on)
    zoom.setAttribute('aria-pressed', String(on))
    zoom.querySelector('span').textContent = on ? 'Zoom out' : 'Zoom in'
    if (on) monitor.hidden = false
    view.focus({ preventScroll: true })
  }
  function toggleZoom() {
    if (seated) setZoom(!zoomed)
  }
  zoom.addEventListener('click', toggleZoom)

  function resize(span) {
    visibleSpan = span
    projection = null
    screen.material = seated && span ? wallpaper : desktop
    monitor.classList.toggle('compact', Boolean(span))
  }

  function project() {
    if (!seated || zoomed) return
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp)
    monitor.hidden = !frustum.intersectsObject(screen)
    if (monitor.hidden) return

    eye.copy(camera.position)
    screen.worldToLocal(eye)
    if (!projection || !eye.equals(lastEye)) {
      projection = visibleSpan
        ? windowProjection(screen.geometry, eye, visibleSpan, view.clientWidth)
        : panelProjection(screen.geometry, eye)
      monitor.style.setProperty('--window-width', projection.width + 'px')
      monitor.style.setProperty('--window-height', projection.height + 'px')
      monitor.style.clipPath = projection.mask
      lastEye.copy(eye)
    }
    const w = view.clientWidth / 2,
      h = view.clientHeight / 2
    viewport.set(w, 0, 0, w, 0, -h, 0, h, 0, 0, 1, 0, 0, 0, 0, 1)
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
    resize,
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
