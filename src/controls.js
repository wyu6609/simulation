import * as THREE from 'three'
import { movePlayer } from './navigation.js'
import { setupFullscreen } from './fullscreen.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils
const byId = (id) => document.getElementById(id)
const deskPitch = -0.169
const standing = { x: 0.76, z: 2.02, y: 1.62, yaw: 2.12, pitch: -0.26 }

export function setupControls({ view, camera, desk, pets, computer, obstacles }) {
  const controls = byId('controls'),
    pose = byId('pose'),
    joy = byId('joy')
  const manual = byId('manual'),
    sensitivity = byId('sensitivity'),
    reduced = byId('reduce')
  const keys = new Set()
  const seat = { x: 0, y: 1.295, z: 1.63, yaw: 0, pitch: deskPitch }
  const player = { ...seat }
  const stick = { x: 0, y: 0, id: null }
  let walking = false,
    transition = null,
    drag = null,
    distance = 0,
    bob = 0
  reduced.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const ray = new THREE.Raycaster()
  const cursor = new THREE.Vector2()
  const hitTargets = [desk.screen, ...pets.cats.map((cat) => cat.root)]
  const touch = window.matchMedia('(pointer: coarse)')
  function resize(aspect) {
    camera.aspect = aspect
    const narrow = clamp((1.65 - aspect) / 1.2, 0, 1)
    const oldPitch = seat.pitch
    const close = touch.matches || view.clientWidth <= 680 || view.clientHeight <= 510 || aspect < 1
    let fov
    if (close) {
      // Aim at the glass itself. Frame its height, letting the ultrawide
      // extend beyond the phone rather than backing the viewer away.
      const center = desk.screen.getWorldPosition(new THREE.Vector3())
      const portrait = 1 - smoothstep(aspect, 0.7, 1.25)
      const distance = 0.83 + 0.05 * portrait
      seat.x = center.x
      seat.y = center.y + 0.065 + 0.14 * portrait
      seat.z = center.z + distance
      seat.pitch = -Math.atan2(seat.y - center.y, distance)
      const target = lerp(0.61, 0.6, portrait)
      const height = view.clientHeight
      const fraction = Math.min(target, Math.max(0.38, 1 - 148 / height))
      const span = desk.screen.geometry.parameters.height / fraction
      fov = THREE.MathUtils.radToDeg(2 * Math.atan(span / (2 * distance)))
      computer.resize(span * aspect)
    } else {
      Object.assign(seat, { x: 0, y: 1.295, z: 1.63, pitch: deskPitch })
      fov = lerp(58, 68, narrow)
      computer.resize(null)
    }
    if (!walking) {
      player.z = seat.z
      player.x = seat.x
      player.y = seat.y
      // Keep the same look offset from the screen when the phone rotates.
      player.pitch = clamp(seat.pitch + (player.pitch - oldPitch), -1.42, 1.42)
    }
    camera.fov = walking ? lerp(69, 64, narrow) : fov
    if (transition) transition.toFov = camera.fov
    camera.updateProjectionMatrix()
  }
  function stopStick() {
    stick.id = null
    stick.x = stick.y = 0
    joy.firstElementChild.style.transform = ''
  }
  function clear() {
    drag = null
    stopStick()
    keys.clear()
    view.classList.remove('action')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  function changePose() {
    if (manual.open) return
    clear()
    walking = !walking
    if (walking) computer.stand()
    else computer.sit(reduced.checked)
    desk.seat.visible = walking && reduced.checked
    const start = { ...player }
    Object.assign(player, walking ? standing : seat)
    if (walking) player.yaw = lerp(standing.yaw, 1.63, smoothstep(1.3 - camera.aspect, 0, 0.75))
    const fov = camera.fov
    resize(camera.aspect)
    transition = null
    if (walking && !reduced.checked) {
      const diff = player.yaw - start.yaw
      start.yaw = player.yaw - Math.atan2(Math.sin(diff), Math.cos(diff))
      transition = { start, t: 0, fromFov: fov, toFov: camera.fov }
    } else if (!reduced.checked) {
      // Cut back to the desk, avoiding a camera path through walls.
      view.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 260 })
    }
    controls.classList.toggle('walking', walking)
    pose.querySelector('span').textContent = walking ? 'Sit down' : 'Stand up'
    byId('move').hidden = joy.hidden = !walking
    pose.blur()
    view.focus({ preventScroll: true })
  }
  pose.addEventListener('click', changePose)
  function showHelp() {
    if (manual.open) return manual.close()
    clear()
    manual.showModal()
  }
  byId('help').addEventListener('click', showHelp)
  manual.addEventListener('close', () => view.focus({ preventScroll: true }))
  manual.addEventListener('click', (event) => {
    if (event.target === manual) manual.close()
  })
  setupFullscreen()

  const handled = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowLeft',
    'ArrowRight',
    'ArrowDown',
    'ArrowUp',
    'KeyE',
    'KeyZ',
    'KeyR',
  ]
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '?' && !e.repeat) return showHelp()
    if (manual.open || !handled.includes(e.code)) return
    e.preventDefault()
    if (e.code === 'KeyE' && !e.repeat) changePose()
    if (!walking && !e.repeat && (e.code === 'KeyZ' || (e.code === 'KeyR' && computer.zoomed)))
      computer.toggleZoom()
    if (e.code === 'KeyR') {
      player.yaw = 0
      player.pitch = walking ? -0.13 : seat.pitch
    }
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  function look(x, y) {
    const speed = Number(sensitivity.value)
    player.yaw -= x * speed
    player.pitch = clamp(player.pitch - y * speed, -1.42, 1.42)
  }
  function hit(x, y) {
    cursor.set((x / view.clientWidth) * 2 - 1, 1 - (y / view.clientHeight) * 2)
    ray.setFromCamera(cursor, camera)
    const found = ray.intersectObjects(hitTargets, true)[0]
    if (!found || found.distance > 3.75) return null
    // Block interaction through walls, the chair or other opaque furnishings.
    const threshold = found.distance - 0.005
    if (walking && ray.intersectObjects(blockers, false).some((i) => i.distance < threshold)) return null
    if (found.object === desk.screen) return desk.screen
    let obj = found.object
    while (obj.parent && !hitTargets.includes(obj)) obj = obj.parent
    return pets.cats.find((cat) => cat.root === obj)
  }
  const blockers = [...desk.screen.parent.children, ...desk.seat.children].filter((o) => o.isMesh && o.castShadow)
  view.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0) return
    view.focus({ preventScroll: true })
    view.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  })
  view.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') view.classList.toggle('action', Boolean(hit(e.clientX, e.clientY)))
      return
    }
    if (e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    drag.moved = true
    view.classList.remove('action')
    const factor = 3.8 / Math.max(590, Math.min(1350, view.clientWidth))
    look(dx * factor, dy * factor)
    drag.x = e.clientX
    drag.y = e.clientY
  })
  view.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const target = !drag.moved && hit(e.clientX, e.clientY)
    drag = null
    if (target?.pet) target.pet()
    else if (target === desk.screen) {
      if (walking) changePose()
      else computer.open()
    }
  })
  view.addEventListener('lostpointercapture', () => {
    drag = null
  })
  const stickMove = (e) => {
    if (e.pointerId !== stick.id) return
    const rect = joy.getBoundingClientRect()
    const x = e.clientX - rect.x - rect.width / 2,
      y = e.clientY - rect.y - rect.height / 2
    const radius = rect.width * 0.325
    const max = Math.max(radius, Math.hypot(x, y))
    stick.x = x / max
    stick.y = y / max
    joy.firstElementChild.style.transform = 'translate(' + stick.x * radius + 'px,' + stick.y * radius + 'px)'
  }
  joy.addEventListener('pointerdown', (e) => {
    if (stick.id !== null) return
    stick.id = e.pointerId
    joy.setPointerCapture(e.pointerId)
    stickMove(e)
  })
  joy.addEventListener('pointermove', stickMove)
  joy.addEventListener('lostpointercapture', stopStick)
  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b))
  function update(dt) {
    if (!manual.open && !computer.zoomed) {
      look(axis('ArrowRight', 'ArrowLeft') * dt * 1.9, axis('ArrowDown', 'ArrowUp') * dt * 1.4)
      if (walking) {
        const forward = axis('KeyW', 'KeyS') - stick.y
        const side = axis('KeyD', 'KeyA') + stick.x
        const speed = (dt * 2.15) / Math.max(1, Math.hypot(forward, side))
        const sin = Math.sin(player.yaw),
          cos = Math.cos(player.yaw)
        const { x, z } = player
        movePlayer(player, (side * cos - forward * sin) * speed, (-forward * cos - side * sin) * speed, obstacles)
        const walked = Math.hypot(x - player.x, z - player.z)
        distance += walked
        bob = lerp(bob, walked > 0 ? 0.021 : 0, 1 - Math.exp(-dt * 11))
      }
    }
    const offset = walking && !reduced.checked ? Math.sin(distance * 8) * bob : 0
    if (transition) {
      const { start, fromFov, toFov } = transition
      transition.t += dt
      const t = smoothstep(transition.t, 0, 0.77)
      desk.seat.visible = t > 0.43
      camera.position.set(
        lerp(start.x, player.x, t),
        lerp(start.y, player.y, smoothstep(transition.t, 0, 0.51)),
        lerp(start.z, player.z, t),
      )
      camera.rotation.set(lerp(start.pitch, player.pitch, t), lerp(start.yaw, player.yaw, t), 0, 'YXZ')
      camera.fov = lerp(fromFov, toFov, t)
      camera.updateProjectionMatrix()
      if (t === 1) transition = null
    } else {
      camera.position.set(player.x, player.y + offset, player.z)
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
    }
  }
  resize(view.clientWidth / view.clientHeight)
  computer.sit(reduced.checked)
  return { resize, update }
}
