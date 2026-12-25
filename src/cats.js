import * as THREE from 'three'
import { hammocks } from './hammocks.js'
import { islandCat, islandSeat, typingActivity } from './island.js'
import { createRoamer } from './roaming.js'

const { sin, cos, PI } = Math
const { lerp, smoothstep, clamp } = THREE.MathUtils

// Pearl Garage's four travel cats, in src/model/tripCats.js order.
// The collars echo their carrier shells. Give even the darkest coat tabby bars.
const coats = [
  {
    name: 'Mochi',
    base: 0x57545a,
    shade: 0x2b2932,
    bib: 0xfffaf0,
    eyes: 0xbebd8f,
    collar: 0x83c6e6,
    blaze: 6.1,
    sock: 4.4,
    pupil: 1.58,
    tilt: -0.034,
    ear: 0.072,
    size: 1,
    width: 1,
  },
  {
    name: 'Miso',
    base: 0x909bac,
    shade: 0x414b59,
    bib: 0xe4e9f0,
    eyes: 0xb6c38a,
    collar: 0x999fa7,
    blaze: 3.6,
    sock: 2.7,
    pupil: 1.72,
    tilt: -0.207,
    ear: 0.045,
    size: 0.964,
    width: 0.93,
  },
  {
    name: 'Bean',
    base: 0x746e68,
    shade: 0x38343a,
    bib: 0xe0d4bf,
    eyes: 0xbbc495,
    collar: 0xf48b3e,
    blaze: 0,
    sock: 11,
    pupil: 1.97,
    tilt: -0.065,
    ear: 0.155,
    size: 0.942,
    width: 0.88,
  },
  {
    name: 'Yuzu',
    base: 0x908883,
    shade: 0x4c484c,
    bib: 0xfffcf5,
    eyes: 0xcbbc91,
    collar: 0xe6dcd2,
    blaze: 4.3,
    sock: 6.4,
    pupil: 1.62,
    tilt: 0.035,
    ear: 0.356,
    size: 0.992,
    width: 0.97,
  },
]

// Model in centimetres. Each part uses a single rigid bone, so the face,
// limbs, moving tail and pet reaction together take just one draw call.
function buildRig(material) {
  const bones = [],
    vertices = [],
    colors = [],
    indices = [],
    weights = []
  const color = new THREE.Color()
  function joint(parent) {
    const j = new THREE.Bone()
    j.userData.index = bones.length
    bones.push(j)
    parent?.add(j)
    return j
  }

  function add(bone, paint, shape) {
    const pos = (shape.index ? shape.toNonIndexed() : shape).attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      if (i % 3 === 0) {
        color.set(
          typeof paint === 'function'
            ? paint(
                (x + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
                (y + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
                (z + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3,
              )
            : paint,
        )
      }
      vertices.push(x, y, z)
      colors.push(color.r, color.g, color.b)
      indices.push(bone.userData.index, 0, 0, 0)
      weights.push(255, 0, 0, 0)
    }
  }

  function oval(bone, paint, x, y, z, w, h, d, angle = 0, detail = 8) {
    const geo = new THREE.SphereGeometry(1, detail, Math.max(5, detail / 2))
    add(bone, paint, geo.scale(w, h, d).rotateZ(angle).translate(x, y, z))
  }

  function line(bone, paint, radius, start, end) {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end)
    const mid = a.clone().lerp(b, 0.5)
    const geo = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 5, 1, true)
    geo.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()),
    )
    add(bone, paint, geo.translate(mid.x, mid.y, mid.z))
  }

  function finish(parent) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    // One rigid influence per vertex. A normalized byte represents 0 and 1
    // exactly and four byte-sized indices accommodate the entire skeleton.
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(indices, 4))
    geo.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weights, 4, true))
    geo.computeVertexNormals()
    const mesh = new THREE.SkinnedMesh(geo, material)
    for (const bone of bones) if (!bone.parent) mesh.add(bone)
    mesh.bind(new THREE.Skeleton(bones))
    mesh.scale.setScalar(0.01)
    // Conservative across all the poses, including an upright tail.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 18, 0), 56)
    parent.add(mesh)
  }
  return { joint, add, oval, line, finish }
}

function sculpt(rig, id) {
  const { joint, add, oval, line } = rig
  const { base, shade, bib, eyes, collar, blaze, sock, pupil } = coats[id]
  const ink = 0x241728,
    pink = 0xff98a1
  const torso = joint(),
    head = joint(),
    lids = joint(head),
    heart = joint()
  const ears = [],
    legs = [],
    tail = []
  const plain = blaze === 0
  const chin = plain ? new THREE.Color(base).lerp(new THREE.Color(bib), 0.46) : bib
  const coat = (x, y, z) => {
    if (y < -4) return chin
    const ring = Math.floor((Math.acos(clamp((z + 1.8) / 16.9, -1, 1)) * 20) / PI)
    const flank = ring > 3 && ring < 17 && (ring + id) % (plain ? 2 : 3) === 0
    if (y > 0 && (Math.abs(x) < 1.45 || (flank && y > 1.3 * sin(ring)))) return shade
    return base
  }
  const back = new THREE.SphereGeometry(1, 20, 20)
  add(
    torso,
    coat,
    back
      .scale(9.6, 16.9, 8.8)
      .rotateX(PI / 2)
      .translate(0, 0, -1.8),
  )
  oval(torso, chin, 0, 0, 8.5, 7.5, 7.3, 7.8, 0, 12)
  oval(torso, collar, 0, 3.5, 9, 8.3, 2.6, 7.5, 0, 12)
  oval(torso, 0xffc046, 0, 2.1, 16.6, 1.55, 1.65, 1.3)
  line(torso, 0x995034, 0.16, [-0.9, 2, 17.65], [0.9, 2, 17.65])

  const faceColor = (x, y, z) => {
    const a = Math.abs(x)
    if (z > 0 && y < -1.7 - 0.37 * a) return chin
    if (!plain && z > 0 && y < blaze && a < 0.55 + (blaze - y) * 0.34) return bib
    if (y > 3.2 && a < 0.72) return shade
    return base
  }
  oval(head, faceColor, 0, 0, 0, 10.6, 8.7, 8.6, 0, 32)
  for (const s of [-1, 1]) {
    const stripe = new THREE.SphereGeometry(1, 8, 6)
    stripe
      .scale(0.83, 2.92, 0.59)
      .rotateX(-0.87)
      .rotateZ(-0.22 * s)
    add(head, shade, stripe.translate(2.35 * s, 6.41, 5.33))
    const ear = joint(head)
    ears.push(ear)
    const outer = new THREE.ConeGeometry(5.05, 9.9, 5)
    add(
      ear,
      base,
      outer
        .scale(1, 1, 0.76)
        .rotateZ(-s * 0.33)
        .translate(0, 3.3, 0),
    )
    const inner = new THREE.ConeGeometry(3.04, 6.95, 4)
    add(
      ear,
      pink,
      inner
        .scale(1, 1, 0.32)
        .rotateX(-0.26)
        .rotateZ(-s * 0.33)
        .translate(0, 3.37, 2.41),
    )
    // High-contrast eyes, flattened into a closed curve for slow blinks.
    const x = s * 4.32
    oval(lids, ink, x, 0, 7.5, 2.47, 2.86, 1.14, 0, 12)
    oval(lids, eyes, x, -0.27, 7.84, 2.22, 2.36, 1.07, 0, 12)
    oval(lids, ink, x, 0.33, 8.34, pupil, 2, 0.95, 0, 12)
    oval(lids, 0xffffff, x - 0.68, 1.18, 9.12, 0.73, 0.75, 0.31)
    oval(lids, 0xfff5dc, x + 0.89, -0.67, 9.14, 0.35, 0.35, 0.21)
    for (const a of [-1, 1]) {
      line(head, ink, 0.26, [x, 0.28, 8.35], [x + a * 1.83, -0.42, 8.14])
    }
    oval(head, chin, s * 1.79, -2.73, 7.82, 2.79, 2.07, 1.38, 0, 12)
    oval(head, 0xf38074, s * 6.83, -2.2, 6.11, 1.23, 0.53, 0.74)
    const smile = [
      [0, -2.43, 9.38],
      [s * 0.98, -3.15, 9.31],
      [s * 1.84, -2.96, 9.24],
    ]
    line(head, ink, 0.17, smile[0], smile[1])
    line(head, ink, 0.17, smile[1], smile[2])
    for (let i = 0; i < 2; i++) {
      oval(head, shade, s * 8.97, 0.11 - i * 2.07, 3.53, 1.35, 0.48, 1.61, s * 0.24)
    }
    for (const i of [-1, 0, 1]) {
      line(head, 0xfff5dc, 0.091, [s * 4.6, -3 + i * 0.55, 7.67], [s * (12.4 - i * i), -3.69 + i * 2.47, 3.81])
    }
  }
  const nose = new THREE.ConeGeometry(1.05, 1.42, 5)
  add(head, 0x9d4652, nose.rotateX(PI).translate(0, -1.95, 9.21))
  oval(head, pink, 0, -1.61, 9.61, 0.81, 0.36, 0.34)

  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const thigh = joint(),
        shin = joint(),
        foot = joint()
      legs.push({ front, side, thigh, shin, foot })
      const bars = (_, y) => (y < -3.8 && y > -6.7 ? shade : base)
      const cuff = (x, y) => (y < -sock ? bib : bars(x, y))
      const paw = plain ? base : bib
      oval(thigh, bars, 0, -4, 0, front ? 3.25 : 4.85, 7.5, front ? 3.53 : 5.51, 0, 12)
      oval(shin, cuff, 0, -4, 0, 2.87, 6.1, 2.88, 0, 12)
      oval(foot, paw, 0, 0.1, 0, 3.28, 2.36, 4, 0, 12)
      if (id === 3) {
        oval(foot, pink, 0, -2.12, 0, 1.58, 0.4, 1.31)
        for (const i of [-1, 0, 1]) oval(foot, pink, i * 1.52, -1.78, 2.6 - i * i * 0.48, 0.61, 0.35, 0.64)
      }
      for (const i of [-1, 0, 1]) {
        oval(foot, paw, i * 1.68, -0.46, 2.94 - i * i * 0.46, 1.32, 1.4, 1.37)
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const bone = joint()
    const color = i >= 10 || i % 4 >= 2 ? shade : base
    const radius = 2.58 - i * 0.065
    const band = new THREE.CylinderGeometry(radius - 0.065, radius, 2.9, 8)
    add(bone, color, band.rotateX(-PI / 2).translate(0, 0, -1.45))
    oval(bone, color, 0, 0, -2.9, radius - 0.06, radius - 0.06, radius)
    tail.push(bone)
  }

  // Small pixel heart only shown during a pet.
  const pattern = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000']
  pattern.forEach((row, y) =>
    [...row].forEach((bit, x) => {
      if (bit === '0') return
      const pixel = new THREE.BoxGeometry(1.24, 1.24, 1.2)
      add(heart, x === 1 && y === 1 ? 0xffcaca : 0xff4169, pixel.translate((x - 3) * 1.2, (3 - y) * 1.2, 0))
    }),
  )
  return { torso, head, ears, lids, legs, tail, heart }
}

function alignLeg(thigh, shin, foot) {
  const hip = thigh.position, knee = shin.position, paw = foot.position
  thigh.scale.y = hip.distanceTo(knee) / 8
  thigh.rotation.x = Math.atan2(hip.z - knee.z, hip.y - knee.y)
  shin.scale.y = knee.distanceTo(paw) / 8
  shin.rotation.x = Math.atan2(knee.z - paw.z, knee.y - paw.y)
}

function poseLegs(legs, walk, sit, phase, desk, leap, scurry, bend, stretch) {
  for (const { side, front, thigh, shin, foot } of legs) {
    // Diagonal pairs alternate. Only lift a paw on its return stroke.
    const a = phase + (side > 0 ? PI : 0) + (front ? 0 : PI + 0.46)
    const lift = Math.max(0, sin(a)) * walk * (1 - leap) * (1 - bend)
    const stride = -cos(a) * (7.7 + 1.6 * scurry) * walk * (1 - leap)
    const x = side * (front ? 4.86 : 5.97)
    const z = front ? 9.3 : -10
    const reach = front ? (10 + (desk ? side * 2 : 0)) * (1 - walk - sit) : 6 * (1 - walk)
    const shoulderY = lerp(8.43 + walk * 9.1 + sit * (front ? 11.4 : 0.55) - bend * (front ? 2.7 : 1.7),
      front ? 8.75 : 18.5, stretch)
    const toeZ = lerp(z + stride + reach, front ? 21.4 + side * 0.42 : -11.6, stretch)
    const toeY = 2.24 + lift * 3.76 + leap * 4
    const height = lerp(4.52, 10.6, walk + (front ? sit : 0)) + lift * 2 + leap * 2 - bend
    const elbowY = lerp(height, front ? 4.15 : 9.7, stretch)
    const elbowZ = lerp(z, toeZ, 0.44) + (front ? -1.73 : -2.72) * walk - bend * 1.4 - (front ? 0.7 : 2.8) * stretch
    thigh.position.set(x, shoulderY, z)
    shin.position.set(x, elbowY, elbowZ)
    foot.position.set(x, toeY, toeZ)
    alignLeg(thigh, shin, foot)
    foot.rotation.x = -lift * 0.3
  }
}

// Alternate little rakes down the panel. Lift the toes away on the upstroke,
// then rest both paws against the wood for a beat before the next burst.
function scratchPaws(legs, weight, reach, time) {
  const t = time % 1.8
  const burst = smoothstep(t, 0, 0.25) * (1 - smoothstep(t, 1.21, 1.55))
  for (const { front, side, thigh, shin, foot } of legs) {
    if (!front) continue
    const phase = 4 * PI * t + (side > 0 ? PI : 0)
    const pull = Math.max(0, cos(phase)) ** 2 * burst
    const x = side * lerp(4.86, 6.8, weight)
    const hip = thigh.position, knee = shin.position, paw = foot.position
    hip.x = knee.x = paw.x = x
    hip.z = lerp(hip.z, 11.7, weight)
    // The toe tips extend 3.7 cm past the ankle at this pitch.
    paw.z = lerp(paw.z, reach - 3.7 - 2.1 * pull, weight) + 2.8 * sin(PI * weight)
    paw.y = lerp(paw.y, 20.6 + 4.6 * sin(phase) * burst, weight * (0.38 + 0.62 * weight))
    knee.y = lerp(knee.y, (hip.y + paw.y) / 2 - 2.7 - pull, weight)
    knee.z = lerp(hip.z, paw.z, 0.47) - 2.2 * sin(weight * PI)
    foot.rotation.x = lerp(foot.rotation.x, -0.84, weight)
    alignLeg(thigh, shin, foot)
  }
}

// Sleeping belly up, forepaws tucked toward the chin and hind legs relaxed.
function sleepingPaws(legs, breath, time, love) {
  for (const { side, front, thigh, shin, foot } of legs) {
    const z = front ? 8 : -9
    const x = side * (front ? 4.5 : 6.6)
    const knee = front ? 5 : -5
    const curl = front ? 0.5 * love + 0.74 * Math.max(0, cos(time * 0.66 + side * 1.57)) ** 22 : 0
    const height = (front ? 19 : 17) + 0.3 * breath + curl * 0.86
    const pawZ = front ? 9 + side - 1.1 * curl : -13 + side
    thigh.position.set(x, 10, z)
    thigh.scale.y = Math.hypot(height - 10, knee - z) / 8
    thigh.rotation.x = Math.atan2(z - knee, 10 - height)
    shin.position.set(x, height, knee)
    shin.scale.y = Math.hypot(2, pawZ - knee) / 8
    shin.rotation.x = Math.atan2(knee - pawZ, -2)
    foot.position.set(x, height + 2, pawZ)
    foot.rotation.set(front ? 2.54 - 0.44 * curl : -2.7, side * 0.2, 0.1 * side)
  }
}

function shadowMaterial() {
  const pixels = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 1024; i++) {
    const r = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5)
    pixels.set([34, 17, 37, 142 * (1 - smoothstep(r, 2, 15.5))], i * 4)
  }
  const texture = new THREE.DataTexture(pixels, 32, 32)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
}

function makeCat(id, material, contact, random, pocket, bedroomPocket) {
  const root = new THREE.Group()
  const { name, size, width, tilt: headTilt, ear: earAngle } = coats[id]
  root.name = name
  root.scale.setScalar(size)
  const watching = id === 0,
    onIsland = id === 1,
    bellyUp = id === 3
  const rig = buildRig(material)
  const { torso, head, ears, lids, legs, tail, heart } = sculpt(rig, id)
  rig.finish(root)
  head.scale.x = width
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.64), contact)
  shadow.rotation.x = -PI / 2
  shadow.position.y = 0.003
  shadow.raycast = () => {}
  root.add(shadow)
  const move = id === 2 && createRoamer(shadow, random, pocket, bedroomPocket)
  if (watching || bellyUp) {
    const { x, y, z, yaw } = hammocks[bellyUp ? 1 : 0]
    root.position.set(x, y, z)
    root.rotation.y = yaw
    shadow.scale.set(0.88, 0.83, 1)
  } else if (onIsland) {
    root.position.copy(islandCat)
    root.rotation.y = Math.atan2(islandSeat.x - islandCat.x, islandSeat.z - islandCat.z)
    shadow.scale.set(0.8, 0.7, 1)
  }
  let sincePet = Infinity,
    scratchTime = 0,
    love = 0,
    startLove = 0,
    heartLift = 0,
    gaze = watching ? 0.82 : 0,
    elevation = watching ? -0.3 : 0
  function pet() {
    // Continue from the current pose on a repeat tap.
    startLove = love
    sincePet = 0
  }
  function update(time, dt = 0, eye) {
    sincePet += dt
    const t = time + id * 4.41
    love = lerp(startLove, 1, smoothstep(sincePet, 0, 0.24)) * (1 - smoothstep(sincePet, 1.18, 1.93))
    const {
      walk,
      sit,
      phase,
      leap = 0,
      scurry = 0,
      bend = 0,
      stretch = 0,
      scratch = 0,
      scratchReach = 0,
      thanks = false,
    } = move ? move(root, dt, love) : { walk: 0, sit: onIsland ? 1 : 0, phase: 0 }
    if (thanks) pet()
    scratchTime = scratch > 0 ? scratchTime + dt : 0
    const rest = 1 - walk - sit
    const sleep = watching ? 0 : bellyUp ? 1 : rest * smoothstep(sin(t * 0.39), -0.88, -0.29) * (1 - love) * (1 - stretch)
    const breath = sin(t * (bellyUp ? 1.63 : 2.68 - id * 0.12))
    const bob = (0.53 + scurry * 0.32) * walk * sin(phase * 2) * (1 - leap)
    torso.position.y = lerp(9.1 + 8.65 * walk + 4.86 * sit + bob - bend * 2.2, 13.74, stretch) + 0.19 * breath
    torso.rotation.x = lerp(-0.49 * sit + bend * 0.055, 0.405, stretch)
    if (bellyUp) torso.rotation.z = PI - 0.15
    torso.scale.y = 1 + 0.018 * breath
    if (bellyUp) sleepingPaws(legs, breath, time, love)
    else poseLegs(legs, walk, sit, phase, watching, leap, scurry, bend, stretch)
    head.position.set(
      0,
      lerp(12.06 + 9.7 * walk + 13.16 * sit - 2.65 * sleep + bob + 2.28 * love - bend * 2.8, 12.1, stretch) + 0.23 * breath,
      lerp(14.35 - sit * 2.9, 16.35, stretch),
    )
    if (scratch) {
      scratchPaws(legs, scratch, scratchReach / (0.01 * size), scratchTime)
      head.position.y += 2.2 * scratch
      head.position.x = 0.68 * scratch * sin(scratchTime * 4 * PI)
      torso.rotation.z = -0.03 * scratch * sin(scratchTime * 4 * PI)
    } else if (move) torso.rotation.z = 0
    // Miso follows the keys, lifting her head just after the typist pauses.
    const glance = onIsland ? typingActivity(time - 0.19) : 0
    const basePitch = lerp(-0.08 - sit * 0.25 + 0.31 * sleep + 0.78 * glance, 0.14, stretch)
    const baseYaw = (onIsland ? 0.19 + 0.63 * glance : 0) + 0.1 * sin(t * 0.81)
    let heartYaw = 0
    if (eye && (!bellyUp || love > 0)) {
      // Resolve the eye in the cat's frame. Fade to neutral behind the
      // ears, avoiding a jump from +pi to -pi as the player passes by.
      const dx = eye.x - root.position.x, dz = eye.z - root.position.z
      const c = cos(root.rotation.y), s = sin(root.rotation.y)
      const unit = 0.01 * root.scale.x
      const side = c * dx - s * dz
      const ahead = s * dx + c * dz - unit * head.position.z
      const range = Math.hypot(side, ahead)
      heartYaw = Math.atan2(side, ahead)
      const visible = smoothstep(ahead / Math.max(0.01, range), -0.72, -0.08)
      const near = 1 - smoothstep(range, 1.35, watching ? 3.6 : 2.55)
      const attentive = watching ? 1 : onIsland ? love : (1 - leap) * (1 - bend) * (1 - scurry) *
        (1 - stretch) * (1 - sleep) * (1 - walk * 0.87)
      const weight = visible * near * attentive * (1 - scratch)
      const up = eye.y - root.position.y - unit * head.position.y
      const rate = 1 - Math.exp(-(watching ? 5 : 7) * dt)
      const targetYaw = clamp(heartYaw, -1.15, 1.24)
      const targetPitch = clamp(-Math.atan2(up, range), -0.86, 0.22)
      gaze = lerp(gaze, weight * (targetYaw - baseYaw), rate)
      elevation = lerp(elevation, weight * (targetPitch - basePitch), rate)
    }
    const pitch = basePitch + elevation
    const yaw = baseYaw + gaze
    head.rotation.set(
      pitch + sin(t * 1.51) * 0.028 - love * 0.22,
      yaw + 0.14 * love,
      headTilt + 0.063 * cos(t * 1.13) + 0.19 * love + 0.24 * sleep,
      'YXZ',
    )
    if (bellyUp) {
      head.position.set(0.6, 10.8 + 0.18 * breath, 15.3)
      head.rotation.set(-0.53 + 0.025 * breath, 0.62, -2.06 + 0.08 * love, 'YXZ')
    }
    ears.forEach((ear, i) => {
      const s = i * 2 - 1
      const twitch = Math.max(0, sin(t * 1.31 + i * 3)) ** 50
      ear.rotation.y = s * (0.28 * twitch + 0.36 * love) - 0.16 * gaze
      ear.position.set(6.61 * s, 5.62, 0.6)
      ear.rotation.z = -s * (earAngle + 0.21 * sleep + 0.27 * twitch + 0.34 * love)
    })
    const blink = smoothstep(cos(1.54 * t - 3.4 + 0.41 * sin(t * 0.74)), 0.97, 0.998)
    lids.scale.y = Math.max(0.003, 1 - Math.max(blink, sleep, love, 0.84 * stretch))
    const raised = walk + stretch
    let x = 0,
      y = lerp(7.52 + 10.71 * walk - bend * 1.7 * walk, 18.61, stretch),
      z = -14.3
    for (let i = 0; i < tail.length; i++) {
      const part = tail[i]
      const wave = sin(t * 1.71 - i * 0.28)
      const curl = watching ? -0.56 - 0.208 * i : -0.68 - 0.26 * i
      const tip = smoothstep(i, 7, 11) * sin(t * 4 - i * 0.48) * (0.06 + love * 0.24)
      const yaw = lerp(curl + 0.057 * wave, 0.24 * wave, raised) + tip
      const low = i < 6 ? -0.51 + i * 0.084 : -0.02
      const high = i < 7 ? 0.78 + 0.133 * i : 1.58 - (i - 6) * 0.21
      const tilt = lerp(low, high, raised) + 0.05 * (wave + 1) * love
      part.position.set(x, y, z)
      part.rotation.set(tilt, yaw, 0, 'YXZ')
      x -= 2.9 * sin(yaw) * cos(tilt)
      y += 2.9 * sin(tilt)
      z -= 2.9 * cos(yaw) * cos(tilt)
    }
    heartLift = love > 0 ? Math.min(13.5, heartLift + dt * 7) : 0
    heart.position.copy(head.position)
    if (love > 0) {
      const facing = eye ? heartYaw : head.rotation.y
      // Shift the lower hammock's reaction to screen left, away from the
      // sleeper. Tip the face toward viewers standing above the floor cat.
      const offset = watching ? -16.5 : 0
      heart.position.x += offset * cos(facing)
      heart.position.z -= offset * sin(facing)
      heart.position.y += watching ? 14.2 + 0.45 * heartLift : 19 + heartLift
      let tilt = 0
      if (eye) {
        const height = eye.y - root.position.y - heart.position.y * root.scale.y * 0.01
        const range = Math.hypot(eye.x - root.position.x, eye.z - root.position.z)
        tilt = clamp(-Math.atan2(height, range), -1.19, 0.74)
      }
      heart.rotation.set(tilt, facing, 0, 'YXZ')
    }
    heart.scale.setScalar(Math.max(0.001, love * (1.1 + 0.11 * sin(t * 9))))
  }
  update(0, 0)
  return {
    root,
    name,
    update,
    hammock: watching || bellyUp,
    get reacting() { return love > 0 },
    pet,
  }
}

export function createCats(scene, random = Math.random, pocket, bedroomPocket) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const contact = shadowMaterial()
  const cats = coats.map((_, id) => makeCat(id, material, contact, random, pocket, bedroomPocket))
  for (const cat of cats) scene.add(cat.root)
  return {
    cats,
    update(time, dt, eye) {
      for (const cat of cats) cat.update(time, dt, eye)
    },
  }
}
