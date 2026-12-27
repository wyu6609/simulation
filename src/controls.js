import { createLookControls } from './lookControls.js'
import './lookControls.css'
import { optionalAnimation } from './uiCompat.js'
import { ensureDialog } from './dialog.js'
import * as THREE from 'three'
import { facingCloset, facingLaundry } from './entryLayout.js'
import { advanceGait, atFrontDoor, deskChair, deskPrompt, deskSwivel, movePlayer, nearbyRest, restSpots, seatedEyeOffset, steer, walkSpeed } from './navigation.js'
import { tubTravel } from './tub.js'
import { setupFullscreen } from './fullscreen.js'
import { advanceRest, startRest } from './player/rest.js'
import { advanceStand, startStand } from './player/stand.js'
import { createRemarks } from './remarks.js'
import { createCarry } from './carry.js'
import { createPCView } from './pcView.js'
import { deskOverviewFov, deskOverviewYaw, deskOverviewPitch, deskGazeFov, deskFocusStep, deskLens } from './deskCamera.js'
import { blocksRay } from './staticRanges.js'
import { reduceMotion } from './settings.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils
const byId = (id) => document.getElementById(id)
const standing = { x: 0.76, z: 2.02, y: 1.62, yaw: 2.12, pitch: -0.26 }
const restIcons = {
  car: 'M4 4h12l2 5h1v7h-2v2h-3v-2H6v2H3v-2H1V9h1zm2 2L5 9h10l-1-3zm-3 5v2h3v-2zm11 0v2h3v-2z',
  closet: 'M1 1h18v18H1zM3 3v14h6V3zm8 0v14h6V3zM6 9h2v3H6zm6 0h2v3h-2z',
  fridge: 'M3 1h14v18H3zM5 3v8h10V3zm0 10v4h10v-4zM6 5h2v4H6zm0 9h2v2H6z',
  cabinet: 'M3 1h14v18H3zM5 3v14h10V3zM7 6h6v2H7zm0 6h6v2H7z',
  cat: 'M2 3h2v2h2v2h8V5h2V3h2v12h-2v2H4v-2H2zm3 7v3h2v-3zm8 0v3h2v-3zm-4 3v2h2v-2z',
  lift: 'M1 8h18v3H1zM3 11h2v7H3zM15 11h2v7h-2zM6 4l4-4 4 4h-3v3H9V4z',
  lamp: 'M5 2h10l3 9H2zM9 11h2v5h4v2H5v-2h4z',
  door: 'M3 1h14v18h-2V3H5v16H3zM7 5h6v14H7zm1 6v2h2v-2z',
  desk: 'M6 1h8v7H6zM3 6h2v4h10V6h2v7h-6v2h5v2h-2v2h-2v-2H8v2H6v-2H4v-2h5v-2H3z',
  couch: 'M3 3h14v4h-3v4H6V7H3zM1 8h4v4h10V8h4v8h-2v2h-2v-2H5v2H3v-2H1z',
  stool: 'M3 2h14v4H3zM5 7h2v5h6V7h2v11h-2v-4H7v4H5z',
  toilet: 'M2 2h5v7H2zM2 10h16v2h-2v2h-3v4H5v-4H4v-2H2zM8 7h10v2H8z',
  bed: 'M1 3h2v7h14V8h2v9h-2v-3H3v3H1zM4 6h4v3H4zM9 7h7v2H9z',
}

export function setupControls({
  view, camera, desk, lift, pets, companion, computer, sound, obstacles, blockers, tub, doors: panels, fixtures, cabinet, closet, laundry, refrigerator, garage = {},
}) {
  const controls = byId('controls'),
    pose = byId('pose'),
    phoneButton = byId('phone'),
    putDown = byId('putDown'),
    restButton = byId('rest'),
    doorExit = byId('doorExit'),
    joy = byId('joy')
  const manual = ensureDialog(byId('manual'))
  let lookSpeed = 1, verticalDirection = 1
  const guidance = createLookControls({onChange({sensitivity, invertY}) {
    lookSpeed = sensitivity
    verticalDirection = invertY ? -1 : 1
  }})
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const keys = new Set()
  const remark = createRemarks(byId('remark'), sound)
  const center = desk.screen.getWorldPosition(new THREE.Vector3())
  const seat = { x: deskChair.x, y: 1.295, z: deskChair.z - seatedEyeOffset, yaw: 0, pitch: 0 }
  const distanceToScreen = seat.z - center.z
  seat.pitch = -Math.atan2(seat.y - center.y, distanceToScreen)
  const player = { ...seat }
  const carry = createCarry(camera, pets.cats, obstacles, panels.map(({ pocket }) => pocket), sound)
  const catPositions = carry.positions
  const landingLabel = putDown.querySelector('span')
  const promptLabel = restButton.querySelector('span')
  const promptIcon = restButton.querySelector('path')
  const thumb = joy.firstElementChild
  const stick = { x: 0, y: 0, id: null, dirty: false }
  const gait = { steps: 0, pace: 0, stride: 0 }
  let walking = false,
    resting = null,
    phoneOpen = false, phoneAmount = 0,
    prompt = null,
    returnPoint = null,
    restMotion = null,
    transition = null,
    drag = null,
    hover = null,
    distance = 0,
    baseFov = 0,
    heldFov = 0,
    deskFov = 0,
    deskFocus = 0
  const pcView = createPCView(desk.glass)
  let inspectingPC = false
  const state = {
    get garage() { return !!garage.active },
    get phoneAmount() { return phoneAmount },
    get inspectingPC() { return inspectingPC },
    player,
    carry,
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
  const hits = []
  const lastAim = new THREE.Quaternion()
  const lastPosition = new THREE.Vector3()
  let checkPanel = true, panelInMotion = false, aimDelay = 0
  // Each door has stable prompts, so reversing a fold never toggles its neighbor.
  function closetPrompts(unit, name) {
    return [false, true].map(open => ({
      id: 'closet', label: (open ? 'Close ' : 'Open ') + name,
      activate: () => unit.setOpen(!open),
    }))
  }
  const shoePrompts = closetPrompts(closet, 'shoe closet')
  const laundryPrompts = closetPrompts(laundry, 'laundry closet')
  function closetAction(ray) {
    if (facingLaundry(player, ray)) return laundryPrompts[Number(laundry.open)]
    if (facingCloset(player, ray)) return shoePrompts[Number(closet.open)]
    return null
  }
  const doors = panels.map(({ pocket, panel, label }) => ({
    pocket, panel,
    open: { id: 'door', pocket, label: 'Open ' + label },
    close: { id: 'door', pocket, label: 'Close ' + label },
  }))
  const hitTargets = [desk.screen, desk.glass, ...pets.cats.map((cat) => cat.root), tub, ...doors.map(door => door.panel)]
  let tubOpen = false, tubProgress = 0
  const touch = window.matchMedia('(pointer: coarse)')
  // Read layout only at startup / resize. A fast drag can otherwise force
  // synchronous layout after every update of the joystick or action prompt.
  let viewWidth = view.clientWidth, viewHeight = view.clientHeight
  let lookScale = 0
  function resize(aspect, width = viewWidth, height = viewHeight) {
    viewWidth = width
    viewHeight = height
    lookScale = 3.8 / Math.max(590, Math.min(1350, width))
    if (stick.id !== null) stopStick()
    camera.aspect = aspect
    const narrow = clamp((1.65 - aspect) / 1.2, 0, 1)
    const mobile = touch.matches || width <= 680 || height <= 510 || aspect < 1
    // Fit the curved edges with the lens. Rotating a phone must not
    // change the distance from the seated shoulders to the keyboard.
    const { geometry } = desk.screen
    const edge = geometry.attributes.position
    const projectedWidth = (2 * Math.abs(edge.getX(0)) * distanceToScreen) / (distanceToScreen - edge.getZ(0))
    const widthSpan = projectedWidth / aspect
    const span = Math.max(widthSpan / 0.90, geometry.parameters.height / 0.39)
    const fov = mobile ? THREE.MathUtils.radToDeg(2 * Math.atan(span / (2 * distanceToScreen))) : lerp(77, 85, narrow)
    // Match the raised phone's lens while browsing. Fit the entire curved
    // panel on narrower displays and leave a margin for outside taps.
    heldFov = height < 480 ? 58 : 46
    const fitSpan = widthSpan / (mobile ? 0.90 : 0.85)
    const fitFov = THREE.MathUtils.radToDeg(2 * Math.atan(fitSpan / (2 * distanceToScreen)))
    const readerFov = !mobile && height < 640 ? 50 : heldFov
    deskFov = Math.min(fov, Math.max(readerFov, fitFov))
    // Bring the phone view closer to eye level with the glass. A steeper
    // angle stretches the near edge of the curved desktop on small screens.
    seat.y = mobile ? center.y + 0.115 : 1.295
    if (!walking) player.y = seat.y
    const pitch = -Math.atan2(seat.y - center.y, distanceToScreen) - (mobile ? 0 : 0.069)
    if (!walking) player.pitch = clamp(player.pitch + pitch - seat.pitch, -1.42, 1.42)
    seat.pitch = pitch
    baseFov = walking ? lerp(69, 64, narrow) : deskOverviewFov(aspect, fov, touch.matches)
    if (garage.active && !mobile) baseFov = 59
    // At pillow height keep both the feet and the room in view, even
    // when rotating a phone without leaving the bed.
    if (resting === restSpots.bed) baseFov = lerp(76, 86, narrow)
    if (resting === restSpots.toilet) baseFov = lerp(76, 95, narrow)
    if (!restMotion && !transition) camera.fov = walking ? baseFov : deskLens(deskGazeFov(baseFov, aspect, player.yaw), deskFov, deskFocus)
    camera.updateProjectionMatrix()
  }
  function stopStick() {
    if (stick.floating) joy.style.transform = ''
    stick.floating = false
    stick.id = null
    stick.x = stick.y = 0
    stick.dirty = false
    if (thumb.style.transform) thumb.style.transform = ''
  }
  function clear() {
    hover = null
    checkPanel = true
    aimDelay = 0
    drag = null
    gait.pace = gait.stride = 0
    stopStick()
    keys.clear()
    view.classList.remove('action')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  const apartmentLabel = view.getAttribute('aria-label')
  function canExit() {
    return !garage.active && !garage.busy && !manual.open && walking && !transition &&
      !restMotion && !resting && !carry.cat && !inspectingPC && !phoneOpen && !phoneAmount && !pose.disabled
  }
  // A tap may land off the crosshair. Project the tap onto exactly the
  // same panel and apply the same height and reach tests as the F prompt.
  const tapAim = {}
  function hitsExit({ direction }) {
    if (!canExit() || direction.z <= 0) return false
    tapAim.x = player.x
    tapAim.y = player.y
    tapAim.z = player.z
    tapAim.yaw = Math.atan2(-direction.x, -direction.z)
    tapAim.pitch = Math.asin(direction.y)
    return atFrontDoor(tapAim)
  }
  function locationLabel(inGarage) {
    byId('floor').textContent = inGarage ? 'B1' : 'Floor 38'
    controls.classList.toggle('garage', inGarage)
    view.setAttribute('aria-label', inGarage
      ? 'B1 garage. Drag to look. Press F to use a car panel, E for portfolio, G to return to the apartment desk or ? for controls.'
      : apartmentLabel)
  }
  async function enterGarage() {
    remark.cancel()
    clear()
    prompt = null
    pose.disabled = doorExit.hidden = restButton.hidden = true
    if (!walking) computer.stand()
    try {
      await garage.enter()
    } catch {
      // The scene loader reports the error. Restore controls in the
      // original room and allow the visitor to retry at the door.
      if (!walking) computer.sit()
      return
    } finally {
      clear()
      pose.disabled = false
      if (!manual.open) view.focus({ preventScroll: true })
    }
    walking = true
    controls.classList.add('walking')
    Object.assign(player, garage.spawn)
    locationLabel(true)
    updatePoseButton()
    resize(camera.aspect)
  }
  doorExit.addEventListener('click', () => {
    if (!doorExit.hidden && canExit() && atFrontDoor(player)) enterGarage()
  })
  function updatePoseButton() {
    const onFoot = walking && !resting && !inspectingPC
    const key = onFoot ? 'G' : 'F'
    pose.setAttribute('aria-keyshortcuts', key)
    pose.querySelector('kbd').textContent = key
    pose.querySelector('span').textContent = garage.active ? 'Return to Apartment Desk'
      : inspectingPC ? 'Back' : onFoot ? 'Desk View' : resting === restSpots.bed ? 'Get up' : 'Stand up'
    byId('move').hidden = joy.hidden = !onFoot || phoneOpen || !!phoneAmount
    if (joy.hidden) guidance.dismissHint()
    else guidance.showHint()
    phoneButton.hidden = inspectingPC || !!carry.cat || resting === restSpots.bed
  }
  function refreshPhone() {
    const active = phoneOpen || phoneAmount > 0
    controls.classList.toggle('phone-active',active)
    phoneButton.setAttribute('aria-pressed',String(phoneOpen))
    phoneButton.querySelector('span').textContent = phoneOpen ? 'Put away' : 'Phone View'
    phoneButton.title = phoneOpen ? 'Put phone away (E)' : 'View portfolio on phone (E)'
    updatePoseButton()
  }
  function finishPhone() {
    if (!walking) computer.sit()
    refreshPhone()
  }
  function togglePhone() {
    if (computer.readingOnFoot || (prompt === deskPrompt && !restButton.hidden)) return
    if (manual.open || inspectingPC || garage.busy || carry.cat || carry.busy || transition || restMotion || resting === restSpots.bed) return
    clear()
    remark.cancel()
    prompt = null
    restButton.hidden = doorExit.hidden = true
    phoneOpen = !phoneOpen
    if (phoneOpen) computer.showPhone()
    else computer.stand()
    if (reduced.matches) phoneAmount = Number(phoneOpen)
    if (!phoneOpen && !phoneAmount) finishPhone()
    else refreshPhone()
    view.focus({ preventScroll: true })
  }
  phoneButton.addEventListener('click',togglePhone)
  function togglePC() {
    clear()
    inspectingPC = !inspectingPC
    if (inspectingPC) {
      doorExit.hidden = restButton.hidden = true
      prompt = null
      pcView.reset()
      if (!walking) computer.stand()
    } else if (!walking) computer.sit()
    updatePoseButton()
    view.focus({ preventScroll: true })
  }
  function changeRest() {
    if (manual.open || carry.cat || phoneOpen || phoneAmount || (!resting && (!prompt || restButton.hidden))) return
    clear()
    restButton.hidden = true
    // Match the desk stand-up. Intentional seat changes animate unless
    // the visitor requests reduced motion at the OS level.
    restMotion = reduced.matches ? null : startRest(camera, resting ?? prompt, !resting, restMotion)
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
    updatePoseButton()
    view.focus({ preventScroll: true })
  }
  function usePrompt() {
    if (restButton.hidden || manual.open || !prompt) return
    if (garage.active) {
      usePanel(garageTarget())
      view.focus({ preventScroll: true })
      return
    }
    // Use the normal desk projection and keep the live monitor session.
    if (prompt === deskPrompt) return changePose()
    if (prompt?.id === 'cat') {
      if (!carry.pickUp(player, prompt)) return
      clear()
      pose.hidden = true
      phoneButton.hidden = true
      putDown.disabled = true
      landingLabel.textContent = 'Put down'
      putDown.hidden = false
      prompt = null
      restButton.hidden = true
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'closet') {
      if (closetAction() === prompt) prompt.activate()
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'fridge') {
      if (refrigerator.nearby(player) === prompt) refrigerator.activate(player, obstacles)
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'cabinet') {
      if (cabinet.nearby(player) === prompt) cabinet.toggle()
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'lift') {
      if (lift.nearby(player) === prompt) lift.toggle()
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'lamp') {
      if (fixtures.nearby(player) === prompt) fixtures.toggle(prompt.name)
      view.focus({ preventScroll: true })
    } else if (prompt?.id === 'door') {
      const { pocket } = prompt
      if (pocket.nearby(player, catPositions)) pocket.toggle(player, catPositions)
      view.focus({ preventScroll: true })
    } else changeRest()
  }
  restButton.addEventListener('click', usePrompt)
  putDown.addEventListener('click', () => {
    if (garage.active || garage.busy || manual.open || !carry.putDown(player)) return
    clear()
    putDown.disabled = true
    view.focus({ preventScroll: true })
  })
  function changePose() {
    if (manual.open || carry.cat || pose.disabled || phoneOpen || phoneAmount) return
    if (inspectingPC) return togglePC()
    if (resting) return changeRest()
    const returning = garage.active
    if (returning) {
      garage.leave()
      locationLabel(false)
      const url = new URL(location.href)
      if (url.searchParams.get('view') === 'garage') {
        url.searchParams.delete('view')
        history.replaceState(history.state, '', url)
      }
    }
    restMotion = null
    clear()
    walking = !walking
    deskFocus = 0
    prompt = null
    doorExit.hidden = restButton.hidden = true
    // The desk exit is a deliberate action. Keep the game's other reduced
    // motion defaults and respect visitors who opt out at the OS level.
    transition = walking && !reduced.matches
      ? startStand(camera, desk.cushion)
      : null
    if (walking) {
      remark.cancel()
      computer.stand()
    } else {
      computer.sit()
      if (!returning) remark('desk')
    }
    if (!transition) desk.cushion.rotation.y = 0
    Object.assign(player, walking ? standing : seat)
    if (walking) player.yaw = lerp(standing.yaw, 1.63, smoothstep(1.3 - camera.aspect, 0, 0.75))
    resize(camera.aspect)
    if (!walking && !returning && !reduceMotion) {
      // Cut back to the desk, avoiding a camera path through walls.
      optionalAnimation(view,[{ opacity: 0.25 }, { opacity: 1 }], { duration: 260 })
    }
    controls.classList.toggle('walking', walking)
    updatePoseButton()
    if (!walking) guidance.replayHint()
    pose.blur()
    view.focus({ preventScroll: true })
  }
  pose.addEventListener('click', changePose)
  function showHelp() {
    if (manual.open) return manual.close()
    clear()
    guidance.dismissHint()
    manual.showModal()
  }
  byId('help').addEventListener('click', showHelp)
  manual.addEventListener('close', () => {
    checkPanel = true
    // Native close is queued. Don't steal focus if the visitor has already
    // returned to the portfolio or selected another control.
    if (document.activeElement === byId('help') || document.activeElement === document.body)
      view.focus({ preventScroll: true })
  })
  manual.addEventListener('click', (event) => {
    if (event.target === manual) manual.close()
  })
  setupFullscreen()

  function exitDisplay() {
    if (manual.open || byId('intro')?.open || garage.busy || inspectingPC) return false
    if (phoneOpen) togglePhone()
    else if (computer.readingDesk) {
      clear()
      computer.sleep()
      guidance.replayHint()
    } else if (computer.readingOnFoot) {
      computer.stand()
      checkPanel = true
    } else if (!walking && !phoneAmount) changePose()
    else return false
    return true
  }
  computer.onExit(exitDisplay)
  computer.onWake(() => {
    clear()
    guidance.dismissHint()
    Object.assign(player, seat)
    desk.cushion.rotation.y = 0
  })
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey || document.fullscreenElement || document.webkitFullscreenElement) return
    if (exitDisplay()) {
      event.stopPropagation()
      event.preventDefault()
    }
  }, true)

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
    'KeyG',
    'KeyF',
    'KeyZ',
    'KeyR',
  ]
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '?' && !e.repeat) return showHelp()
    if (inspectingPC && !manual.open && ['Escape', 'KeyF', 'KeyE'].includes(e.code)) {
      e.preventDefault()
      if (!e.repeat) togglePC()
      return
    }
    if (manual.open || garage.busy || carry.busy) return
    if (e.key === 'Enter' && computer.sleepingDesk && !e.repeat && !e.isComposing &&
        !e.defaultPrevented && !byId('intro')?.open && (e.target === view || e.target === document.body)) {
      e.preventDefault()
      sound.click()
      return computer.open()
    }
    if (!handled.includes(e.code)) return
    if (inspectingPC && !e.code.startsWith('Arrow')) return
    e.preventDefault()
    if (computer.readingOnFoot) {
      if (!e.repeat && (e.code === 'KeyZ' || e.code === 'KeyR')) exitDisplay()
      return
    }
    if (e.code === 'KeyE' && !e.repeat) return togglePhone()
    if (phoneOpen || phoneAmount) {
      if (phoneOpen && phoneAmount === 1 && e.code === 'KeyZ' && !e.repeat) computer.toggleZoom()
      return
    }
    if (walking && e.code === 'KeyZ') {
      if (e.repeat || resting || restMotion || transition || carry.cat || pose.disabled) return
      clear()
      showPrompt(null)
      doorExit.hidden = true
      computer.readOnFoot()
      return
    }
    if (e.code === 'KeyF' && !e.repeat && !computer.zoomed) {
      if (!walking || resting) return changePose()
      if (carry.cat) return putDown.click()
      // Seats and doors act directly. Only physical button presses and
      // the other prompts should trigger the UI click sound.
      if (garage.active) return usePanel(garageTarget())
      if (!doorExit.hidden && canExit() && atFrontDoor(player)) return enterGarage()
      if (prompt?.id === 'cat' || prompt?.id === 'lamp' || prompt?.id === 'lift') return restButton.click()
      return usePrompt()
    }
    if (e.code === 'KeyG' && !e.repeat && walking && !resting) return changePose()
    if (!walking && !e.repeat && (e.code === 'KeyZ' || (e.code === 'KeyR' && computer.zoomed)))
      return computer.toggleZoom()
    if (computer.readingDesk) return
    if (e.code === 'KeyR') {
      player.yaw = garage.active ? garage.spawn.yaw : resting?.view.yaw ?? 0
      player.pitch = garage.active ? garage.spawn.pitch : resting?.view.pitch ?? (walking ? -0.13 : seat.pitch)
    }
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  function look(x, y) {
    if (computer.readingDesk || (!x && !y)) return
    guidance.dismissHint()
    const speed = lookSpeed
    if (inspectingPC) return pcView.turn(x * speed, y * speed)
    player.yaw -= x * speed
    if (resting) player.yaw = clamp(player.yaw, resting.facing - 1.45, resting.facing + 1.45)
    player.pitch = clamp(player.pitch - y * speed, resting === restSpots.bed ? -0.22 : -1.42, 1.42)
  }
  function garageTarget() {
    // The apartment occlusion pass shortens this ray. Never carry its old
    // range over to the garage or sample stale world matrices after a turn.
    camera.updateMatrixWorld()
    ray.setFromCamera(cursor.set(0,0), camera)
    ray.far = Infinity
    return garage.hit(ray)
  }
  function usePanel(target) {
    if (!target) return
    target.activate()
    checkPanel = true
  }
  function updateGaragePrompt(dt) {
    if (manual.open) return showPrompt(null)
    // Dragging is not an interaction with a panel. Hide the transient
    // aim hint and resolve it once after release; actual taps/F still pick
    // the full model immediately.
    if (drag?.moved) {
      checkPanel = true
      return showPrompt(null)
    }
    // Avoid a full vehicle raycast on every idle frame. Refresh at up to
    // 15 Hz during a turn, and resolve actual taps and key presses afresh.
    // The final pose is applied after input, even for instant motion.
    // Recheck once after it settles while the camera is stationary.
    if (panelInMotion && !garage.moving) checkPanel = true
    panelInMotion = garage.moving
    aimDelay -= dt
    if (!checkPanel && (aimDelay > 0 || (!garage.moving &&
      lastPosition.equals(camera.position) && lastAim.equals(camera.quaternion)))) return
    const target = garageTarget()
    lastPosition.copy(camera.position)
    lastAim.copy(camera.quaternion)
    aimDelay = 1 / 15
    checkPanel = false
    if (target?.label !== prompt?.label) showPrompt(target ? { id: 'car', label: target.label } : null)
  }
  function setRay(x, y) {
    cursor.set((x / viewWidth) * 2 - 1, 1 - (y / viewHeight) * 2)
    ray.setFromCamera(cursor, camera)
    ray.far = Infinity
  }
  function hitsPhone(e) {
    // The glass, metal rim and camera cutout all belong to the handset.
    // Check the actual projected model only for a possible outside tap.
    setRay(e.clientX, e.clientY)
    const onPhone = ray.intersectObject(computer.phoneModel, true, hits).length > 0
    hits.length = 0
    return onPhone
  }
  function hit(x, y) {
    if (garage.busy || transition || restMotion || carry.busy || inspectingPC || phoneOpen || phoneAmount) return null
    setRay(x, y)
    if (garage.active) return garage.hit(ray)
    if (walking && !resting) {
      const action = !carry.cat && (closetAction(ray.ray) ?? refrigerator.nearby(player, ray.ray) ?? cabinet.nearby(player, ray.ray) ?? lift.nearby(player, ray.ray))
      if (action) return action
      if (hitsExit(ray.ray)) return doorExit
      const lamp = fixtures.nearby(player, ray.ray)
      if (lamp) return lamp
    }
    ray.far = 3.75
    const found = ray.intersectObjects(hitTargets, true, hits)[0]
    hits.length = 0
    const companionDistance = companion.pick(ray.ray)
    const typist = companionDistance <= ray.far && (!found || companionDistance < found.distance)
    if (!typist && !found) return null
    // Block interaction through walls, the chair or other opaque furnishings.
    ray.far = (typist ? companionDistance : found.distance) - 0.005
    if (typist || walking || found.object === desk.glass) {
      for (const mesh of blockers) {
        if (mesh.visible && mesh.parent.visible && blocksRay(mesh, ray, hits)) {
          hits.length = 0
          return null
        }
      }
    }
    if (typist) return companion
    if (found.object === desk.glass) return !carry.cat && !resting && found.distance < 2.2 ? desk.glass : null
    if (found.object === desk.screen) return resting || carry.cat ? null : desk.screen
    let obj = found.object
    while (obj.parent && !hitTargets.includes(obj)) obj = obj.parent
    for (const door of doors) {
      if (door.panel === obj) return walking && !resting && found.distance < 1.46 && door.pocket.canToggle(player, catPositions) ? door : null
    }
    if (obj === tub) return walking && !resting && player.x > 5.02 && player.z > 5.17 && found.distance < 2.3 ? tub : null
    for (const cat of pets.cats) if (cat.root === obj) return cat
    return null
  }
  view.addEventListener('pointerleave', () => {
    hover = null
    view.classList.remove('action')
  })
  const game = byId('game')
  game.addEventListener('pointerdown', (e) => {
    // The enlarged reader makes the canvas inert. Only its exposed
    // backdrop belongs to the game, never the iframe or HUD controls.
    if (e.target !== (computer.zoomed ? game : view) || e.button !== 0 ||
        manual.open || carry.busy || garage.busy || (phoneAmount && !phoneOpen)) return
    if (phoneOpen && !computer.zoomed && hitsPhone(e)) return
    // Capture each thumb independently, even if the look drag began first.
    if (e.pointerType === 'touch' && !joy.hidden && !computer.zoomed && !computer.readingOnFoot &&
        stick.id === null && e.clientX < viewWidth / 2 && e.clientY > viewHeight / 2 &&
        beginStick(e, true)) return
    if (drag) return
    hover = null
    if (!computer.zoomed) view.focus({ preventScroll: true })
    e.target.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, phone: phoneOpen, zoom: computer.zoomed }
  })
  game.addEventListener('pointermove', (e) => {
    if (stick.floating && stick.id === e.pointerId) return stickMove(e)
    if (!drag) {
      if (e.target === view && e.pointerType === 'mouse' && !phoneOpen && !phoneAmount &&
          !computer.zoomed && !computer.readingDesk) hover = e
      return
    }
    if (e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return
      drag.moved = true
      if (!drag.phone && !drag.zoom && !computer.readingDesk) {
        if (e.pointerType === 'touch') guidance.onTouchLook()
        else guidance.dismissHint()
      }
      view.classList.remove('action')
    }
    if (drag.phone || drag.zoom) return
    look(dx * lookScale, dy * lookScale * verticalDirection)
    drag.x = e.clientX
    drag.y = e.clientY
  })
  game.addEventListener('pointerup', (e) => {
    if (stick.floating && stick.id === e.pointerId) {
      // A tap on a cat, drawer or door must still work in the movement area.
      const tapped = !stick.moved && Math.hypot(e.clientX - stick.cx, e.clientY - stick.cy) < 5
      stopStick()
      if (!tapped || phoneOpen || computer.zoomed || manual.open) return
    } else {
      if (e.pointerId !== drag?.id) return
      const press = drag
      drag = null
      if (press.moved || Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 5 ||
          press.phone !== phoneOpen || press.zoom !== computer.zoomed || manual.open) return
    }
    if (phoneOpen) {
      if (computer.zoomed || !hitsPhone(e)) exitDisplay()
      return
    }
    if (computer.zoomed) return exitDisplay()
    const target = hit(e.clientX, e.clientY)
    if (garage.active) return usePanel(target)
    // Consume the first outside tap, even over an interactive scene object.
    // The glass still counts as inside while its iframe is loading.
    if (computer.readingDesk) {
      if (target !== desk.screen) exitDisplay()
      return
    }
    if (!target && !walking && !inspectingPC) return exitDisplay()
    if (target === doorExit) return enterGarage()
    if (target === companion) companion.react(camera.position)
    else if (target?.pet) target.pet()
    else if (target?.id === 'closet') target.activate()
    else if (target?.id === 'fridge') refrigerator.activate(player, obstacles)
    else if (target?.id === 'cabinet') cabinet.toggle()
    else if (target?.id === 'lift') lift.toggle()
    else if (target?.id === 'lamp') fixtures.toggle(target.name)
    else if (target?.pocket) target.pocket.toggle(player, catPositions)
    else if (target === desk.glass) togglePC()
    else if (target === tub) tubOpen = !tubOpen
    else if (target === desk.screen) {
      sound.click()
      if (walking) changePose()
      else computer.open()
    }
  })
  for (const type of ['lostpointercapture', 'pointercancel']) {
    game.addEventListener(type, (e) => {
      if (e.pointerId === drag?.id) drag = null
      if (e.pointerId === stick.id) stopStick()
    })
  }
  const stickMove = (e) => {
    if (e.pointerId !== stick.id) return
    if (!stick.moved && Math.hypot(e.clientX - stick.cx, e.clientY - stick.cy) >= 5) stick.moved = true
    const { x, y } = stick
    steer(stick, e.clientX - stick.cx, e.clientY - stick.cy)
    if (stick.x !== x || stick.y !== y) stick.dirty = true
  }
  // A quick pan or joystick release can start Chromium's native fling and
  // swallow the next button click despite touch-action: none. Both surfaces
  // already handle pointer events. Keep native scrolling on the portfolio.
  for (const surface of [view,joy]) {
    surface.addEventListener('touchstart', e => e.preventDefault(), { passive: false })
  }
  function beginStick(e, floating) {
    const rect = joy.getBoundingClientRect()
    if (!rect.width) return false
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2
    stick.floating = floating
    stick.moved = false
    stick.cx = floating ? e.clientX : cx
    stick.cy = floating ? e.clientY : cy
    if (floating) joy.style.transform = `translate(${stick.cx - cx}px, ${stick.cy - cy}px)`
    stick.radius = rect.width * 0.325
    stick.id = e.pointerId
    const targetSurface = floating ? view : joy
    targetSurface.setPointerCapture(e.pointerId)
    stickMove(e)
    return true
  }
  joy.addEventListener('pointerdown', (e) => {
    if (garage.busy || stick.id !== null || e.button !== 0 || phoneOpen || phoneAmount) return
    beginStick(e, false)
  })
  joy.addEventListener('pointermove', stickMove)
  joy.addEventListener('pointerup', (e) => {
    if (e.pointerId === stick.id) stopStick()
  })
  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b))
  function updateApartment(dt) {
    lift.update(dt, reduced.matches)
    cabinet.update(dt, reduced.matches)
    closet.update(reduced.matches ? 1 : dt)
    laundry.update(reduced.matches ? 1 : dt)
    refrigerator.update(dt, player, reduced.matches)
    // Reverse from the current position if the glass is tapped mid-slide.
    tub.userData.reusePose = tubProgress === Number(tubOpen)
    if (!tub.userData.reusePose) {
      tubProgress = reduced.matches ? Number(tubOpen) : clamp(tubProgress + (tubOpen ? dt : -dt) / 0.56, 0, 1)
      tub.position.x = tubTravel * smoothstep(tubProgress, 0, 1)
    }
  }
  function updateApartmentPrompt(dt) {
    const busy = !walking || !!transition || !!restMotion || manual.open || !!resting || !!carry.cat || pose.disabled || phoneOpen || !!phoneAmount || computer.readingOnFoot
    let door = null
    for (const { pocket, panel, open, close } of doors) {
      pocket.update(dt, player, catPositions, reduced.matches)
      panel.userData.reusePose = panel.position.z === pocket.offset
      if (!panel.userData.reusePose) panel.position.z = pocket.offset
      if (!busy && pocket.nearby(player, catPositions)) door = pocket.open ? close : open
    }
    const lamp = busy ? null : fixtures.nearby(player)
    const storage = busy ? null : closetAction() ?? refrigerator.nearby(player)
    const hideExit = busy || !!door || !!lamp || !!storage || !atFrontDoor(player)
    const target = busy || !hideExit ? null
      : lamp ?? door ?? storage ?? cabinet.nearby(player) ?? carry.nearby(player) ?? lift.nearby(player) ?? nearbyRest(player)
    if (doorExit.hidden !== hideExit) doorExit.hidden = hideExit
    showPrompt(target)
  }
  function showPrompt(target) {
    if (target !== prompt) {
      prompt = target
      if (target) {
        restButton.classList.toggle('desk', target === deskPrompt)
        restButton.classList.toggle('pickup', target.id === 'cat')
        restButton.classList.toggle('cabinet', target.id === 'cabinet' || target.id === 'closet' || target.id === 'fridge' || target.id === 'car')
        if (promptLabel.textContent !== target.label) promptLabel.textContent = target.label
        if (promptIcon.getAttribute('d') !== restIcons[target.id]) promptIcon.setAttribute('d', restIcons[target.id])
      }
      if (restButton.hidden !== !target) restButton.hidden = !target
    }
  }
  function update(dt) {
    if (garage.busy) return
    deskFocus = walking || inspectingPC ? 0 : deskFocusStep(deskFocus, computer.readingDesk, dt, reduced.matches || computer.zoomed)
    if (phoneAmount !== Number(phoneOpen)) {
      phoneAmount = reduced.matches ? Number(phoneOpen) : clamp(phoneAmount + dt * (phoneOpen ? 2.65 : -3.3),0,1)
      if (!phoneOpen && !phoneAmount) finishPhone()
    }
    // Input may arrive much faster than the display. Publish only the
    // final thumb position, once per frame, without quantizing steering.
    if (stick.dirty) {
      thumb.style.transform = 'translate(' + stick.x * stick.radius + 'px,' + stick.y * stick.radius + 'px)'
      stick.dirty = false
    }
    if (!garage.active) updateApartment(dt)
    if (inspectingPC) {
      if (keys.size && !manual.open) look(axis('ArrowRight', 'ArrowLeft') * dt * 1.4, axis('ArrowDown', 'ArrowUp') * dt)
      pcView.apply(camera)
      return
    }
    // High polling-rate mice can deliver several events per frame. Test
    // only the most recent hover and always resolve taps at release.
    if (hover) {
      view.classList.toggle('action', Boolean(hit(hover.clientX, hover.clientY)))
      hover = null
    }
    if (!manual.open && !computer.zoomed && !carry.busy && !phoneOpen && !phoneAmount) {
      if (keys.size) look(axis('ArrowRight', 'ArrowLeft') * dt * 1.9, axis('ArrowDown', 'ArrowUp') * dt * 1.4)
      if (walking && !resting && !restMotion && !transition) {
        const forward = (keys.size ? axis('KeyW', 'KeyS') : 0) - stick.y
        const side = (keys.size ? axis('KeyD', 'KeyA') : 0) + stick.x
        let walked = 0
        if (forward || side) {
          const speed = (dt * walkSpeed) / Math.max(1, Math.hypot(forward, side))
          const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw)
          const { x, z } = player
          movePlayer(player, (side * cos - forward * sin) * speed, (-forward * cos - side * sin) * speed,
            garage.active ? garage.obstacles : obstacles)
          walked = Math.hypot(x - player.x, z - player.z)
          distance += walked
        }
        if (walked || gait.pace || gait.stride) advanceGait(gait, walked, dt)
      }
    }
    if (!garage.active) updateApartmentPrompt(dt)
    const offset = walking && !reduceMotion ? -0.012 * gait.pace * Math.cos(gait.steps * Math.PI * 2) : 0
    if (restMotion) {
      if (advanceRest(restMotion, camera, player, baseFov, dt)) {
        restMotion = null
        if (resting) remark(resting.id)
      }
      return
    }
    if (transition) {
      if (advanceStand(transition, camera, desk.cushion, player, baseFov, dt)) transition = null
    } else {
      const down = smoothstep(-player.pitch, 0.58, 1.29)
      const portrait = 1 - smoothstep(camera.aspect, 0.48, 0.78)
      camera.position.set(player.x, player.y + offset, player.z)
      if (!walking) {
        const yaw = deskSwivel(Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw)))
        if (desk.cushion.rotation.y !== yaw) desk.cushion.rotation.y = yaw
        camera.position.x = deskChair.x - seatedEyeOffset * Math.sin(yaw)
        camera.position.z = deskChair.z - seatedEyeOffset * Math.cos(yaw)
      }
      const handView = carry.cat ? 1 : phoneAmount
      const viewYaw = walking ? player.yaw : deskOverviewYaw(camera.aspect, touch.matches, player.yaw, deskFocus, handView)
      const viewPitch = walking ? player.pitch : deskOverviewPitch(camera.aspect, touch.matches, player.pitch, seat.pitch, player.yaw, deskFocus, handView)
      if (camera.rotation.x !== viewPitch || camera.rotation.y !== viewYaw || camera.rotation.z !== 0) {
        camera.rotation.set(viewPitch, viewYaw, 0, 'YXZ')
      }
      // Leave room for both sleeves in portrait when looking down.
      const seatedFov = deskGazeFov(baseFov, camera.aspect, player.yaw)
      const overview = lerp(seatedFov, 70 + 18 * portrait, down)
      let fov = walking ? baseFov + 11 * portrait * down : deskLens(overview, deskFov, deskFocus)
      if (carry.cat) {
        carry.update(dt, player)
        const wide = 1 - smoothstep(camera.aspect, 0.48, 1.15)
        fov = lerp(fov, 72 + 28 * wide, carry.weight)
        if (!carry.cat) {
          putDown.hidden = true
          pose.hidden = false
          phoneButton.hidden = false
          // A second tap at the same spot must not sit the player at the desk.
          pose.disabled = true
          window.setTimeout(() => { pose.disabled = false }, 400)
        } else if (!carry.busy) {
          const { action, canPlace } = carry
          if (landingLabel.textContent !== action) landingLabel.textContent = action
          if (putDown.disabled === canPlace) putDown.disabled = !canPlace
        }
      }
      // Frame the held screen consistently, including the unusually wide
      // portrait desk lens. Keep room for the HUD on short displays.
      if (phoneAmount) {
        fov = lerp(fov, heldFov, smoothstep(phoneAmount, 0, 1))
      }
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    }
    if (garage.active && !phoneOpen && !phoneAmount && !computer.zoomed) updateGaragePrompt(dt)
  }
  resize(viewWidth / viewHeight)
  const initial = new URLSearchParams(location.search).get('view')
  if (initial === 'pc') togglePC()
  else if (initial === 'garage') enterGarage()
  else computer.sit()
  updatePoseButton()
  return {
    resize, update, state,
    showDeskHint() { if (computer.sleepingDesk && !walking && !inspectingPC && !phoneOpen) guidance.replayHint() },
    get deskZooming() { return !walking && !inspectingPC && deskFocus !== Number(computer.readingDesk) },
    get readingPhone() { return phoneOpen && phoneAmount === 1 },
    get interacting() {
      return !!(keys.size || stick.id !== null || drag || transition || restMotion || carry.busy || garage.moving || garage.busy || phoneAmount !== Number(phoneOpen) || this.deskZooming)
    },
  }
}
