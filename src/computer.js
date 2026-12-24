import * as THREE from 'three'

const WIDTH = 1440
const HEIGHT = 600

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
    zoom.hidden = false
    opened = false
    monitor.classList.remove('online', 'waiting', 'slow')
    monitor.querySelector('.opening').textContent = 'Opening portfolio…'
    frame.inert = true
    frame.tabIndex = -1
    if (reduced) return open()
    cursor.hidden = false
    // All positions are in the screen's 1440 x 600 local coordinate system.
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

  function project() {
    if (!seated || zoomed) return
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp)
    monitor.hidden = !frustum.intersectsObject(screen)
    if (monitor.hidden) return

    eye.copy(camera.position)
    screen.worldToLocal(eye)
    if (!eye.equals(lastEye)) {
      projection = panelProjection(screen.geometry, eye)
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
      monitor.style.transform = 'matrix3d(' + m.join(',') + ')'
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
