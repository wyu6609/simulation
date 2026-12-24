import * as THREE from 'three'
import { createSkyline } from './skyline.js'
import { createInterior } from './interior.js'
import { createCats } from './cats.js'
import { createDesk } from './desk.js'
import { displays } from './displays.js'
import { setupControls } from './controls.js'

const view = document.querySelector('#view')
const loading = document.querySelector('#loading')

function lightApartment(scene, renderer) {
  scene.add(new THREE.HemisphereLight(0xffefd9, 0x9787c0, 1.95))
  const sun = new THREE.DirectionalLight(0xffce90, 2.25)
  sun.position.set(4.2, 5.2, -6)
  sun.target.position.set(0, 0, 3)
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  // Furnishings never move. Cats use animated contact shadows separately.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, bottom: -5, top: 5, near: 0.5, far: 22 })
  sun.shadow.normalBias = 0.009
  sun.shadow.bias = -0.00024
  scene.getObjectByName('Apartment').castShadow = true
  const bounce = new THREE.DirectionalLight(0xffdcc6, 0.78)
  bounce.position.set(-2, 2, 5)
  scene.add(bounce)
  const monitor = new THREE.PointLight(0x9eb5ff, 0.18, 1.5, 1.8)
  monitor.position.set(0, 1.13, 0.82)
  scene.add(monitor)
}

async function start() {
  const renderer = new THREE.WebGLRenderer({
    canvas: view,
    antialias: false,
    powerPreference: 'high-performance',
  })
  const camera = new THREE.PerspectiveCamera(58, 1, 0.018, 3000)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf7a68c)
  const textures = await displays()
  const sky = createSkyline(scene)
  const obstacles = createInterior(scene)
  const desk = createDesk(scene, textures)
  const pets = createCats(scene)
  lightApartment(scene, renderer)
  const game = setupControls({ view, camera, desk, pets, obstacles: [...obstacles, ...desk.obstacles] })
  function resize() {
    const w = view.clientWidth,
      h = view.clientHeight
    const scale = Math.min(devicePixelRatio, Math.sqrt(1_670_000 / (w * h)), w < 760 ? 1.55 : 1)
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false)
    game.resize(w / h)
  }
  window.addEventListener('resize', resize)
  resize()
  let last = performance.now(),
    time = 0
  function draw(now) {
    const dt = Math.min(0.085, Math.max(0, (now - last) * 0.001))
    last = now
    time += dt
    game.update(dt)
    textures.update()
    sky(time)
    pets.update(time, dt)
    renderer.render(scene, camera)
  }
  draw(last)
  loading.hidden = true
  document.querySelector('#controls').hidden = false
  renderer.setAnimationLoop(draw)
  view.addEventListener('webglcontextlost', () => {
    loading.hidden = false
    loading.textContent = 'Restoring the apartment…'
  })
  view.addEventListener('webglcontextrestored', () => location.reload())
}

start().catch((error) => {
  console.error(error)
  loading.textContent =
    'The apartment needs WebGL 2. Try a browser with hardware acceleration enabled, or visit the portfolio above.'
})
