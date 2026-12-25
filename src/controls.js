import * as THREE from 'three'
import { advanceGait, atFrontDoor, movePlayer, nearbyRest, restSpots, steer, walkSpeed } from './navigation.js'
import { tubTravel } from './tub.js'
import { setupFullscreen } from './fullscreen.js'
import { advanceRest, startRest } from './player/rest.js'
import { createRemarks } from './remarks.js'
import { reduceMotion } from './settings.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils
const byId = (id) => document.getElementById(id)
const deskPitch = -0.169
const standing = { x: 0.76, z: 2.02, y: 1.62, yaw: 2.12, pitch: -0.26 }
const restIcons = {
  lamp: 'M5 2h10l3 9H2zM9 11h2v5h4v2H5v-2h4z',
  door: 'M3 1h14v18h-2V3H5v16H3zM7 5h6v14H7zm1 6v2h2v-2z',
  couch: 'M3 3h14v4h-3v4H6V7H3zM1 8h4v4h10V8h4v8h-2v2h-2v-2H5v2H3v-2H1z',
  stool: 'M3 2h14v4H3zM5 7h2v5h6V7h2v11h-2v-4H7v4H5z',
  toilet: 'M2 2h5v7H2zM2 10h16v2h-2v2h-3v4H5v-4H4v-2H2zM8 7h10v2H8z',
  bed: 'M1 3h2v7h14V8h2v9h-2v-3H3v3H1zM4 6h4v3H4zM9 7h7v2H9z',
}

export function setupControls({
  view, camera, desk, pets, computer, sound, obstacles, blockers, tub, doors: panels, fixtures,
}) {
  const controls = byId('controls'),
    pose = byId('pose'),
    restButton = byId('rest'),
    doorExit = byId('doorExit'),
    joy = byId('joy')
  const manual = byId('manual'),
    sensitivity = byId('sensitivity')
  const keys = new Set()
  const remark = createRemarks(byId('remark'), sound)
  const seat = { x: 0, y: 1.295, z: 1.63, yaw: 0, pitch: deskPitch }
  const player = { ...seat }
  const stick = { x: 0, y: 0, id: null }
  const gait = { steps: 0, pace: 0, stride: 0 }
  let walking = false,
    resting = null,
    prompt = null,
    returnPoint = null,
    restMotion = null,
    transition = null,
    drag = null,
    hover = null,
    distance = 0,
    baseFov = 0
  const state = {
    player,
    gait,
    get walking() {
      return walking
    },
    get resting() {
      return resting
    },
    get restMotion() {
      return restMotion
    },
    get distance() {
      return distance
    },
    get transition() {
      return transition
    },
  }
  const ray = new THREE.Raycaster()
  const cursor = new THREE.Vector2()
  const doors = panels.map(({ pocket, panel, label }) => ({
    pocket, panel,
    open: { id: 'door', pocket, label: 'Open ' + label },
    close: { id: 'door', pocket, label: 'Close ' + label },
  }))
  const hitTargets = [desk.screen, ...pets.cats.map((cat) => cat.root), tub, ...doors.map(door => door.panel)]
  const bean = pets.cats.find((cat) => cat.name === 'Bean').root.position
  let tubTarget = tub.position.x
  const touch = window.matchMedia('(pointer: coarse)')
  function resize(aspect) {
    if (stick.id !== null) stopStick()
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
    // At pillow height keep both the feet and the room in view, even
    // when rotating a phone without leaving the bed.
    if (resting === restSpots.bed) baseFov = lerp(76, 86, narrow)
    if (resting === restSpots.toilet) baseFov = lerp(76, 95, narrow)
    if (!restMotion) camera.fov = baseFov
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
    gait.pace = gait.stride = 0
    stopStick()
    keys.clear()
    view.classList.remove('action')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  // A look gesture and F (or a tap) can arrive between two draws. Recheck
  // the aim at activation so a stale prompt can't navigate away.
  doorExit.addEventListener('click', event => {
    if (doorExit.hidden || manual.open || !walking || resting || !atFrontDoor(player)) event.preventDefault()
  })
  function changeRest() {
    if (manual.open || (!resting && (!prompt || restButton.hidden))) return
    clear()
    restButton.hidden = true
    restMotion = reduceMotion ? null : startRest(camera, resting ?? prompt, !resting, restMotion)
    if (resting) {
      // Step back into the same clear spot, looking out into the room.
      const interrupted = restMotion && restMotion.start < 0.5
      Object.assign(player, returnPoint, { yaw: interrupted ? returnPoint.yaw : player.yaw, pitch: -0.14 })
      returnPoint = null
      resting = null
    } else {
      returnPoint = { ...player }
      resting = prompt
      Object.assign(player, resting.view)
      if (!restMotion) remark(resting.id)
    }
    prompt = null
    resize(camera.aspect)
    byId('move').hidden = joy.hidden = !!resting
    pose.querySelector('span').textContent = resting === restSpots.bed ? 'Get up' : resting ? 'Stand up' : 'Desk View'
    view.focus({ preventScroll: true })
  }
  restButton.addEventListener('click', () => {
    if (prompt?.id === 'lamp') {
      if (fixtures.nearby(player) === prompt) fixtures.toggle(prompt.name)
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'door') {
      const { pocket } = prompt
      if (pocket.nearby(player, bean)) pocket.toggle(player, bean)
      view.focus({ preventScroll: true })
    } else changeRest()
  })
  function changePose() {
    if (manual.open) return
    if (resting) return changeRest()
    restMotion = null
    clear()
    walking = !walking
    prompt = null
    doorExit.hidden = restButton.hidden = true
    if (walking) computer.stand()
    else {
      computer.sit()
      remark('desk')
    }
    desk.seat.visible = walking && reduceMotion
    const start = { ...player, z: camera.position.z }
    Object.assign(player, walking ? standing : seat)
    if (walking) player.yaw = lerp(standing.yaw, 1.63, smoothstep(1.3 - camera.aspect, 0, 0.75))
    const fov = camera.fov
    resize(camera.aspect)
    transition = null
    if (walking && !reduceMotion) {
      const diff = player.yaw - start.yaw
      start.yaw = player.yaw - Math.atan2(Math.sin(diff), Math.cos(diff))
      transition = { start, t: 0, fromFov: fov, toFov: camera.fov }
    } else if (!reduceMotion) {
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
      if (!restButton.hidden) return restButton.click()
    }
    if (manual.open || !handled.includes(e.code)) return
    e.preventDefault()
    if (e.code === 'KeyE' && !e.repeat) changePose()
    if (!walking && !e.repeat && (e.code === 'KeyZ' || (e.code === 'KeyR' && computer.zoomed)))
      computer.toggleZoom()
    if (e.code === 'KeyR') {
      player.yaw = resting?.view.yaw ?? 0
      player.pitch = resting?.view.pitch ?? (walking ? -0.13 : seat.pitch)
    }
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  function look(x, y) {
    const speed = Number(sensitivity.value)
    player.yaw -= x * speed
    if (resting) player.yaw = clamp(player.yaw, resting.facing - 1.45, resting.facing + 1.45)
    player.pitch = clamp(player.pitch - y * speed, resting === restSpots.bed ? -0.22 : -1.42, 1.42)
  }
  function hit(x, y) {
    if (transition || restMotion) return null
    cursor.set((x / view.clientWidth) * 2 - 1, 1 - (y / view.clientHeight) * 2)
    ray.setFromCamera(cursor, camera)
    if (walking && !resting) {
      const lamp = fixtures.nearby(player, ray.ray)
      if (lamp) return lamp
    }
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
    if (found.object === desk.screen) return resting ? null : desk.screen
    let obj = found.object
    while (obj.parent && !hitTargets.includes(obj)) obj = obj.parent
    const door = doors.find(({ panel }) => obj === panel)
    if (door) return walking && !resting && found.distance < 1.46 && door.pocket.canToggle(player, bean) ? door : null
    if (obj === tub) return walking && !resting && player.x > 5.02 && player.z > 5.17 && found.distance < 2.3 ? tub : null
    return pets.cats.find((cat) => cat.root === obj)
  }
  view.addEventListener('pointerleave', () => {
    hover = null
    view.classList.remove('action')
  })
  view.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0 || computer.zoomed) return
    hover = null
    view.focus({ preventScroll: true })
    view.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  })
  view.addEventListener('pointermove', (e) => {
    if (computer.zoomed) return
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
    const target = !computer.zoomed && !drag.moved && hit(e.clientX, e.clientY)
    drag = null
    if (target?.pet) target.pet()
    else if (target?.id === 'lamp') fixtures.toggle(target.name)
    else if (target?.pocket) target.pocket.toggle(player, bean)
    else if (target === tub) tubTarget = tubTarget < tubTravel / 2 ? tubTravel : 0
    else if (target === desk.screen) {
      sound.click()
      if (walking) changePose()
      else computer.open()
    }
  })
  for (const type of ['lostpointercapture', 'pointercancel']) {
    view.addEventListener(type, (e) => {
      if (e.pointerId === drag?.id) drag = null
    })
  }
  const stickMove = (e) => {
    if (e.pointerId !== stick.id) return
    steer(stick, e.clientX - stick.cx, e.clientY - stick.cy)
    const radius = stick.radius
    joy.firstElementChild.style.transform = 'translate(' + stick.x * radius + 'px,' + stick.y * radius + 'px)'
  }
  joy.addEventListener('pointerdown', (e) => {
    if (stick.id !== null || e.button !== 0) return
    const rect = joy.getBoundingClientRect()
    stick.cx = rect.x + rect.width / 2
    stick.cy = rect.y + rect.height / 2
    stick.radius = rect.width * 0.325
    stick.id = e.pointerId
    joy.setPointerCapture(e.pointerId)
    stickMove(e)
  })
  joy.addEventListener('pointermove', stickMove)
  for (const type of ['lostpointercapture', 'pointercancel', 'pointerup']) {
    joy.addEventListener(type, (e) => {
      if (e.pointerId === stick.id) stopStick()
    })
  }
  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b))
  function update(dt) {
    if (tub.position.x !== tubTarget) {
      const dx = tubTarget - tub.position.x
      tub.position.x += reduceMotion ? dx : clamp(dx, -dt * 1.55, dt * 1.55)
    }
    // High polling-rate mice can deliver several events per frame. Test
    // only the most recent hover and always resolve taps at release.
    if (hover) {
      view.classList.toggle('action', Boolean(hit(hover.clientX, hover.clientY)))
      hover = null
    }
    if (!manual.open && !computer.zoomed) {
      look(axis('ArrowRight', 'ArrowLeft') * dt * 1.9, axis('ArrowDown', 'ArrowUp') * dt * 1.4)
      if (walking && !resting && !restMotion) {
        const forward = axis('KeyW', 'KeyS') - stick.y
        const side = axis('KeyD', 'KeyA') + stick.x
        const speed = (dt * walkSpeed) / Math.max(1, Math.hypot(forward, side))
        const sin = Math.sin(player.yaw),
          cos = Math.cos(player.yaw)
        const { x, z } = player
        movePlayer(player, (side * cos - forward * sin) * speed, (-forward * cos - side * sin) * speed, obstacles)
        const walked = Math.hypot(x - player.x, z - player.z)
        distance += walked
        advanceGait(gait, walked, dt)
      }
    }
    const busy = !walking || !!transition || !!restMotion || manual.open || !!resting
    let door = null
    for (const { pocket, panel, open, close } of doors) {
      pocket.update(dt, player, bean, reduceMotion)
      panel.position.z = pocket.offset
      if (!busy && pocket.nearby(player, bean)) door = pocket.open ? close : open
    }
    const lamp = busy ? null : fixtures.nearby(player)
    const hideExit = busy || !!door || !!lamp || !atFrontDoor(player)
    const target = busy || !hideExit ? null : lamp ?? door ?? nearbyRest(player)
    if (doorExit.hidden !== hideExit) doorExit.hidden = hideExit
    if (target !== prompt) {
      prompt = target
      if (target) {
        restButton.querySelector('span').textContent = target.label
        restButton.querySelector('path').setAttribute('d', restIcons[target.id])
      }
      restButton.hidden = !target
    }
    const offset = walking && !reduceMotion ? -0.012 * gait.pace * Math.cos(gait.steps * Math.PI * 2) : 0
    if (restMotion) {
      if (advanceRest(restMotion, camera, player, baseFov, dt)) {
        restMotion = null
        if (resting) remark(resting.id)
      }
      return
    }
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
  computer.sit()
  return { resize, update, state }
}
