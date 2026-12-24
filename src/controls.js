import * as THREE from 'three'
import { atCouch, atFrontDoor, movePlayer } from './navigation.js'
import { setupFullscreen } from './fullscreen.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils
const byId = (id) => document.getElementById(id)
const deskPitch = -0.169
const standing = { x: 0.76, z: 2.02, y: 1.62, yaw: 2.12, pitch: -0.26 }
const couch = { x: -2.61, z: 2.32, y: 1.25, yaw: -1.02, pitch: -0.14 }

export function setupControls({ view, camera, desk, pets, computer, sound, bedroomDoor, obstacles, blockers }) {
  const controls = byId('controls'),
    pose = byId('pose'),
    sit = byId('couch'),
    doorExit = byId('doorExit'),
    joy = byId('joy')
  const manual = byId('manual'),
    sensitivity = byId('sensitivity'),
    reduced = byId('reduce')
  const keys = new Set()
  const seat = { x: 0, y: 1.295, z: 1.63, yaw: 0, pitch: deskPitch }
  const player = { ...seat }
  const stick = { x: 0, y: 0, id: null }
  let walking = false,
    returnPoint = null,
    transition = null,
    drag = null,
    hover = null,
    distance = 0,
    bob = 0,
    baseFov = 0
  const state = {
    player,
    get walking() {
      return walking
    },
    get resting() {
      return returnPoint !== null
    },
    get distance() {
      return distance
    },
    get transition() {
      return transition
    },
  }
  reduced.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const ray = new THREE.Raycaster()
  const cursor = new THREE.Vector2()
  const hitTargets = [desk.screen, bedroomDoor.mesh, ...pets.cats.map((cat) => cat.root)]
  const touch = window.matchMedia('(pointer: coarse)')
  function resize(aspect) {
    camera.aspect = aspect
    const narrow = clamp((1.65 - aspect) / 1.2, 0, 1)
    const oldPitch = seat.pitch
    const mobile = touch.matches || view.clientWidth <= 680 || view.clientHeight <= 510 || aspect < 1
    let fov
    if (mobile) {
      // Fit both ends of the curved display in portrait. In landscape leave
      // space at the sides for the second monitor and hammock cats.
      const center = desk.screen.getWorldPosition(new THREE.Vector3())
      const portrait = 1 - smoothstep(aspect, 0.55, 1.25)
      const distance = 1.04 + 0.2 * portrait
      seat.x = center.x
      seat.y = center.y + 0.18
      seat.z = center.z + distance
      seat.pitch = -Math.atan2(seat.y - center.y, distance)
      const { geometry } = desk.screen
      const edge = geometry.attributes.position
      const projectedWidth = (2 * Math.abs(edge.getX(0)) * distance) / (distance - edge.getZ(0))
      const span = Math.max(projectedWidth / (aspect * 0.93), geometry.parameters.height / 0.4)
      fov = THREE.MathUtils.radToDeg(2 * Math.atan(span / (2 * distance)))
    } else {
      Object.assign(seat, { x: 0, y: 1.295, z: 1.63, pitch: deskPitch })
      fov = lerp(58, 68, narrow)
    }
    if (!walking) {
      player.z = seat.z
      player.x = seat.x
      player.y = seat.y
      // Keep the same look offset from the screen when the phone rotates.
      player.pitch = clamp(seat.pitch + (player.pitch - oldPitch), -1.42, 1.42)
    }
    baseFov = walking ? lerp(69, 64, narrow) : fov
    camera.fov = baseFov
    if (transition) transition.toFov = camera.fov
    camera.updateProjectionMatrix()
  }
  function stopStick() {
    stick.id = null
    stick.x = stick.y = 0
    joy.firstElementChild.style.transform = ''
  }
  function clear() {
    hover = null
    drag = null
    stopStick()
    keys.clear()
    view.classList.remove('action')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  function changeCouch() {
    if (manual.open || (!returnPoint && sit.hidden)) return
    clear()
    bob = 0
    sit.hidden = true
    if (returnPoint) {
      // Step back into the same clear spot, looking out into the room.
      Object.assign(player, returnPoint, { yaw: player.yaw, pitch: couch.pitch })
      returnPoint = null
    } else {
      returnPoint = { ...player }
      Object.assign(player, couch)
    }
    byId('move').hidden = joy.hidden = !!returnPoint
    pose.querySelector('span').textContent = returnPoint ? 'Stand up' : 'Desk View'
    if (!reduced.checked) view.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 240 })
    view.focus({ preventScroll: true })
  }
  sit.addEventListener('click', changeCouch)
  function changePose() {
    if (manual.open) return
    if (returnPoint) return changeCouch()
    clear()
    walking = !walking
    doorExit.hidden = sit.hidden = true
    if (walking) computer.stand()
    else computer.sit(reduced.checked)
    desk.seat.visible = walking && reduced.checked
    const start = { ...player, z: camera.position.z }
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
    pose.querySelector('span').textContent = walking ? 'Desk View' : 'Stand up'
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
    if (e.code === 'KeyF' && !e.repeat && !manual.open) {
      if (!doorExit.hidden) return doorExit.click()
      if (!sit.hidden) return sit.click()
    }
    if (manual.open || !handled.includes(e.code)) return
    e.preventDefault()
    if (e.code === 'KeyE' && !e.repeat) changePose()
    if (!walking && !e.repeat && (e.code === 'KeyZ' || (e.code === 'KeyR' && computer.zoomed)))
      computer.toggleZoom()
    if (e.code === 'KeyR') {
      player.yaw = returnPoint ? couch.yaw : 0
      player.pitch = returnPoint ? couch.pitch : walking ? -0.13 : seat.pitch
    }
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  function look(x, y) {
    const speed = Number(sensitivity.value)
    player.yaw -= x * speed
    if (returnPoint) player.yaw = clamp(player.yaw, -Math.PI + 0.12, -0.12)
    player.pitch = clamp(player.pitch - y * speed, -1.42, 1.42)
  }
  function hit(x, y) {
    if (transition) return null
    cursor.set((x / view.clientWidth) * 2 - 1, 1 - (y / view.clientHeight) * 2)
    ray.setFromCamera(cursor, camera)
    ray.far = 3.75
    const found = ray.intersectObjects(hitTargets, true)[0]
    if (!found) return null
    // Block interaction through walls, the chair or other opaque furnishings.
    ray.far = found.distance - 0.005
    if (walking) {
      for (const mesh of blockers) {
        if (mesh.visible && mesh.parent.visible && ray.intersectObject(mesh, false).length) return null
      }
    }
    if (found.object === bedroomDoor.mesh) return walking ? bedroomDoor : null
    if (found.object === desk.screen) return returnPoint ? null : desk.screen
    let obj = found.object
    while (obj.parent && !hitTargets.includes(obj)) obj = obj.parent
    return pets.cats.find((cat) => cat.root === obj)
  }
  view.addEventListener('pointerleave', () => {
    hover = null
    view.classList.remove('action')
  })
  view.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0) return
    hover = null
    view.focus({ preventScroll: true })
    view.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  })
  view.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') hover = e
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
    if (target === bedroomDoor) bedroomDoor.toggle(player)
    else if (target?.pet) target.pet()
    else if (target === desk.screen) {
      sound.click()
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
    // High polling-rate mice can deliver several events per frame. Test
    // only the most recent hover and always resolve taps at release.
    if (hover) {
      view.classList.toggle('action', Boolean(hit(hover.clientX, hover.clientY)))
      hover = null
    }
    bedroomDoor.update(dt, player, pets.cats, reduced.checked)
    if (!manual.open && !computer.zoomed) {
      look(axis('ArrowRight', 'ArrowLeft') * dt * 1.9, axis('ArrowDown', 'ArrowUp') * dt * 1.4)
      if (walking && !returnPoint) {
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
    const busy = !walking || !!transition || manual.open || !!returnPoint
    const hideExit = busy || !atFrontDoor(player)
    const hideSit = busy || !atCouch(player)
    if (doorExit.hidden !== hideExit) doorExit.hidden = hideExit
    if (sit.hidden !== hideSit) sit.hidden = hideSit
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
      // Lean over the keyboard only when looking into the lap. Keep the
      // normal, responsive monitor framing and standing eye position intact.
      const down = smoothstep(-player.pitch, 0.58, 1.29)
      const portrait = 1 - smoothstep(camera.aspect, 0.48, 0.78)
      const lean = walking ? 0 : down * smoothstep(Math.cos(player.yaw), 0, 0.8)
      camera.position.set(player.x, player.y + offset, lerp(player.z, 1.23 + 0.09 * portrait, lean))
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
      // Leave room for both sleeves in portrait when looking down.
      const fov = baseFov + (walking ? 11 : 8) * portrait * down
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    }
  }
  resize(view.clientWidth / view.clientHeight)
  computer.sit(reduced.checked)
  return { resize, update, state }
}
