import * as THREE from 'three'
import { hammocks } from './hammocks.js'
import { islandCat, islandSeat, typingActivity } from './island.js'
import { createRoamer } from './roaming.js'
import { installCatPicking } from './catPicking.js'
import { catDetail, catIndices } from './catLod.js'

const { sin, cos, PI } = Math
const { lerp, smoothstep, clamp } = THREE.MathUtils

// Individual coats and proportions based on the four pets’ reference photos.
const grayBicolor = { base: 0x666461, shade: 0x565451, bib: 0xf4f0e7 }
// Slightly darker diffuse colors compensate for the bright kitchen and
// window lighting in Snowball and Shadow’s usual perches.
const darkBicolor = { base: 0x494a4e, shade: 0x3b3c40, bib: 0xe6e2da }
const coats = [
  {
    name: 'Ninja',
    ...grayBicolor,
    eyes: 0xa7ac79,
    blaze: 6.1,
    pupil: 0.62,
    tilt: -0.034,
    ear: 0.072,
    size: 1,
    width: 1,
  },
  {
    name: 'Snowball',
    ...darkBicolor,
    eyes: 0xc1ba70,
    blaze: 5.0,
    pupil: 0.65,
    tilt: -0.207,
    ear: 0.045,
    size: 0.964,
    width: 0.93,
  },
  {
    name: 'Loki',
    base: 0x686967,
    shade: 0x4c4d4c,
    bib: 0xd5c9b7,
    eyes: 0x9aab89,
    blaze: 0,
    pupil: 1.04,
    tilt: -0.065,
    ear: 0.155,
    size: 0.942,
    width: 0.88,
  },
  {
    name: 'Shadow',
    ...darkBicolor,
    eyes: 0x929873,
    blaze: 3.8,
    pupil: 1.22,
    tilt: 0.035,
    ear: 0.356,
    size: 0.992,
    width: 0.97,
  },
]

// Model in centimetres. Each part uses a single rigid bone, so the face,
// limbs, moving tail and pet reaction together take just one draw call.
function buildRig(material, indicesFor) {
  const bones = [],
    vertices = [],
    colors = [],
    normals = [],
    indices = [],
    weights = [],
    triangles = [],
    spheres = [],
    parts = []
  const color = new THREE.Color()
  function joint(parent) {
    const j = new THREE.Bone()
    j.userData.index = bones.length
    bones.push(j)
    parent?.add(j)
    return j
  }

  function add(bone, paint, shape, keepRows = false) {
    const { position: pos, normal } = shape.attributes
    const offset = vertices.length / 3
    const count = shape.index?.count ?? pos.count
    if (shape instanceof THREE.SphereGeometry) {
      const { widthSegments: width, heightSegments } = shape.parameters
      const height = Math.floor(heightSegments)
      spheres.push({ start: triangles.length, count, offset, width, height, keepRows })
    }
    parts.push({
      bone: bone.userData.index, start: triangles.length, count,
      bounds: new THREE.Box3().setFromBufferAttribute(pos),
    })
    for (let i = 0; i < count; i++) {
      triangles.push(offset + (shape.index ? shape.index.getX(i) : i))
    }
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      color.set(typeof paint === 'function' ? paint(x, y, z) : paint)
      normals.push(Math.round(normal.getX(i) * 32767), Math.round(normal.getY(i) * 32767), Math.round(normal.getZ(i) * 32767))
      vertices.push(x, y, z)
      colors.push(Math.round(color.r * 65535), Math.round(color.g * 65535), Math.round(color.b * 65535))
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
    const { full, distant } = indicesFor(triangles, spheres)
    geo.setIndex(full)
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('color', new THREE.Uint16BufferAttribute(colors, 3, true))
    // One rigid influence per vertex. A normalized byte represents 0 and 1
    // exactly and four byte-sized indices accommodate the entire skeleton.
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(indices, 4))
    geo.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weights, 4, true))
    geo.setAttribute('normal', new THREE.Int16BufferAttribute(normals, 3, true))
    const mesh = new THREE.SkinnedMesh(geo, material)
    for (const bone of bones) if (!bone.parent) mesh.add(bone)
    mesh.bind(new THREE.Skeleton(bones))
    mesh.scale.setScalar(0.01)
    // Conservative across all the poses, including an upright tail.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 18, 0), 56)
    installCatPicking(mesh, parts)
    parent.add(mesh)
    return { bones, setDetail: catDetail(mesh, distant) }
  }
  return { joint, add, oval, line, finish }
}

function sculpt(rig, id) {
  const { joint, add, oval, line } = rig
  const { base, shade, bib, eyes, blaze, pupil } = coats[id]
  const ink = 0x241728
  const torso = joint(),
    head = joint(),
    lids = joint(head),
    heart = joint()
  const ears = [],
    legs = [],
    tail = []
  const ninja = id === 0, snowball = id === 1, loki = id === 2, shadow = id === 3
  const tabby = !ninja
  const plain = loki
  const chin = plain ? new THREE.Color(base).lerp(new THREE.Color(bib), 0.22) : bib
  // Ninja is a solid blue-gray bicolor, not a tabby. Blend short
  // irregular patch edges into the fur instead of painting geometric stripes.
  const gray = new THREE.Color(base), cream = new THREE.Color(bib), stripeGray = new THREE.Color(shade)
  const fur = new THREE.Color()
  const edge = (x, y, z) => 0.28 * sin(x * 1.43 + y * 0.91 + z * 1.12) +
    0.12 * sin(x * 3.1 - y * 2.7 + z * 2.3)
  const mixFur = (x, y, z, whiteWeight, stripe = 0) => fur.copy(gray)
    .lerp(stripeGray, stripe)
    .multiplyScalar(0.985 + 0.024 * sin(x * 2.1 + y * 1.8 + z * 2.5))
    .lerp(cream, smoothstep(whiteWeight + edge(x, y, z), -0.7, 0.7))
  const coat = (x, y, z) => {
    // Contiguous white underside and throat on the bicolors; Loki has
    // only a small pale throat patch and a muted lighter belly.
    const belly = (loki ? -8.0 : ninja ? -4.1 : -7.8) - y - 0.17 * Math.abs(x) + 0.09 * z
    const chest = z - (loki ? 14.5 : ninja ? 9.2 : 12.2) - 0.34 * Math.abs(x) - 0.18 * y
    const bands = tabby ? (loki ? 0.43 : 0.61) *
      smoothstep(cos(z * 0.86 + 0.13 * y + 0.2 * sin(x * 0.6)), 0.5, 0.94) : 0
    return mixFur(x, y, z, Math.max(belly, chest), bands)
  }
  const back = new THREE.SphereGeometry(1, 40, 28)
  add(torso, coat, back.scale(ninja ? 11.2 : loki ? 10.7 : 9.6,
    ninja ? 17.4 : 16.9, ninja || loki ? 9.3 : 8.8).rotateX(PI / 2).translate(0, 0, -1.8), true)
  oval(torso, (x, y, z) => mixFur(x, y, z,
    loki ? Math.min(z - 12.5, 3.2 - Math.abs(x), 2.8 - Math.abs(y + 1.1)) :
      z - (ninja ? 6.8 : 10.1) - (ninja ? 0.22 : 0.45) * Math.abs(x) - 0.18 * y),
    0, 0.1, 8.8, 8.1, 7.65, 7.7, 0, 26)

  const faceColor = (x, y, z) => {
    const a = Math.abs(x)
    // Narrow pointed blaze with uneven edges and a continuous muzzle.
    const center = 0.18 + 0.2 * sin(y * 0.49)
    const stripe = loki ? -100 : Math.min(blaze - y, (ninja ? 0.8 : 0.62) +
      (blaze - y) * (ninja ? 0.29 : 0.33) - Math.abs(x - center), z - 3.3)
    const muzzle = Math.min((loki ? -4.6 : ninja ? -0.95 : -2.2) - y + 0.11 * a - 0.025 * a * a, z + 0.7)
    const cheek = Math.min((loki ? -7.2 : ninja ? -2.1 : -4.4) - y, z + 4.1)
    const forehead = smoothstep(y, 1.4, 4.6) * smoothstep(cos(a * 1.4 + 0.24 * y), 0.5, 0.94)
    const temple = smoothstep(a, 4.6, 8.1) * smoothstep(cos(y * 1.82 + z * 0.43), 0.65, 0.98)
    return mixFur(x, y, z, Math.max(stripe, muzzle, cheek),
      tabby ? (loki ? 0.65 : 0.57) * Math.max(forehead, temple) : 0)
  }
  oval(head, faceColor, 0, 0, 0, ninja ? 9.9 : 10.6, 8.7, 8.6, 0, 64)
  for (const s of [-1, 1]) {
    const ear = joint(head)
    ears.push(ear)
    // Rounded tapered pinnae with muted gray-pink interiors.
    function pinna(w, h, d) {
      const geo = new THREE.SphereGeometry(1, 20, 14)
      const pos = geo.attributes.position
      for (let j = 0; j < pos.count; j++) {
        const y = pos.getY(j)
        const taper = 1 - 0.5 * y
        pos.setXYZ(j, pos.getX(j) * w * taper, y * h, pos.getZ(j) * d * taper)
      }
      geo.computeVertexNormals()
      return geo
    }
    const outer = pinna(3.75, snowball || loki ? 5.0 : 4.65, 2.2)
    const earInterior = new THREE.Color(shadow || snowball ? 0xa38a83 : 0x98807f)
    const angle = -s * 0.33
    add(ear, (x, y, z) => {
      const u = cos(angle) * x + sin(angle) * (y - 3.3)
      const v = -sin(angle) * x + cos(angle) * (y - 3.3)
      const mask = Math.min(2.75 - Math.abs(u) - 0.25 * Math.max(v, 0), v + 2.75, 3.75 - v, z - 0.65)
      return fur.copy(gray).lerp(earInterior, smoothstep(mask, -0.28, 0.4))
    }, outer.rotateZ(angle).translate(0, 3.3, 0))
    // High-contrast eyes, flattened into a closed curve for slow blinks.
    const x = s * 3.95
    {
      // Almond-shaped, quietly narrowed olive eyes and slender vertical pupils.
      const eyePart = (paint, offsetX, y, depth, w, h, d) => {
        const geo = new THREE.SphereGeometry(1, 20, 10)
        add(lids, paint, geo.scale(w, h, d).rotateZ(s * 0.16).rotateY(s * 0.42)
          .translate(x + offsetX + s * depth * 0.39, y, 7.65 + depth * 0.92))
      }
      const eyeHeight = snowball ? 1.43 : loki ? 1.18 : 0.95
      eyePart(0x453e36, 0, 0, 0, 2.35, eyeHeight + 0.26, 0.48)
      eyePart(eyes, 0, 0.01, 0.29, 2.06, eyeHeight, 0.28)
      eyePart(0x242421, 0, 0.02, 0.52, pupil, eyeHeight * 0.92, 0.11)
      eyePart(0xfffcf0, -0.39, 0.36, 0.64, 0.17, 0.18, 0.06)
      oval(head, chin, s * 1.75, -2.72, 7.84, 2.52, 1.68, 1.15, 0, 20)
      for (let j = 0; j < 3; j++) {
        oval(head, 0xada49a, s * (2.6 + j * 0.51), -2.5 - j * 0.34, 9.05 - j * 0.23, 0.115, 0.115, 0.08, 0, 8)
      }
      for (const i of [-1, 0, 1, 2]) {
        const start = [s * 3.15, -2.7 + i * 0.49, 8.75 - i * 0.15]
        const mid = [s * 7.5, -2.9 + i * 0.85, 7.0]
        const end = [s * (12.0 - 0.35 * i * i), -3.5 + i * 1.72, 4.7]
        line(head, 0xece6dd, 0.045, start, mid)
        line(head, 0xece6dd, 0.038, mid, end)
      }
    }
  }
  {
    const nose = new THREE.Shape()
    nose.moveTo(-1.02, 0.19)
    nose.quadraticCurveTo(-1.12, 0.54, -0.53, 0.6)
    nose.quadraticCurveTo(0, 0.37, 0.53, 0.6)
    nose.quadraticCurveTo(1.12, 0.54, 1.02, 0.19)
    nose.quadraticCurveTo(0.65, -0.05, 0, -0.63)
    nose.quadraticCurveTo(-0.65, -0.05, -1.02, 0.19)
    add(head, loki ? 0x74605d : snowball ? 0xe69b9f : 0xd49296, new THREE.ExtrudeGeometry(nose, {
      depth: 0.16, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8,
    }).translate(0, -1.89, 9.53))
    line(head, 0x8e6664, 0.065, [0, -2.54, 9.51], [0, -3.03, 9.4])
    for (const side of [-1, 1]) {
      line(head, 0x9b837a, 0.047, [0, -3.03, 9.4], [side * 0.88, -3.37, 8.93])
      line(head, 0x9b837a, 0.047, [side * 0.88, -3.37, 8.93], [side * 1.61, -3.29, 8.94])
    }
  }

  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const thigh = joint(),
        shin = joint(),
        foot = joint()
      legs.push({ front, side, thigh, shin, foot })
      const legStripe = (y, z) => tabby ? (snowball ? 0.72 : 0.48) *
        smoothstep(cos(y * 1.25 + z * 0.18), 0.5, 0.95) : 0
      const bars = (x, y, z) => mixFur(x, y, z, -100, legStripe(y, z))
      const cuff = (x, y, z) => mixFur(x, y, z,
        loki ? -100 : -y - (front ? (snowball ? 8.2 : shadow ? 7.05 : 6.4) + side * 0.35 : ninja ? 4.2 : 6.8) + 0.21 * x,
        legStripe(y, z))
      const paw = plain ? base : bib
      oval(thigh, bars, 0, -4, 0, front ? 3.25 : (ninja || loki ? 5.25 : 4.85), 7.5, front ? 3.53 : 5.51, 0, 18)
      oval(shin, cuff, 0, -4, 0, 2.87, 6.1, 2.88, 0, 24)
      oval(foot, snowball && front ? (x, y, z) => mixFur(x, y, z, z - 0.45 - 0.26 * Math.abs(x)) : paw, 0, 0.1, 0, 3.28, 2.36, 4, 0, 20)
      const pad = loki ? 0x79605f : 0xd7979a
      oval(foot, pad, 0, -2.12, 0, 1.58, 0.4, 1.31)
      for (const i of [-1, 0, 1]) oval(foot, pad, i * 1.52, -1.78, 2.6 - i * i * 0.48, 0.61, 0.35, 0.64)
      for (const i of [-1, 0, 1]) {
        oval(foot, paw, i * 1.68, -0.46, 2.94 - i * i * 0.46, 1.32, 1.4, 1.37)
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const bone = joint()
    const color = (x, y, z) => mixFur(x, y, z, -100, tabby ? (snowball ? 0.92 : loki ? 0.75 : 0.52) * smoothstep(cos((i * 2.9 - z) * 0.94), 0.21, 0.85) : 0)
    const radius = ninja ? 2.42 - i * 0.08 : 2.58 - i * 0.065
    const band = new THREE.CylinderGeometry(radius - 0.065, radius, 2.9, 16)
    add(bone, color, band.rotateX(-PI / 2).translate(0, 0, -1.45))
    oval(bone, color, 0, 0, -2.9, radius - 0.06, radius - 0.06, radius, 0, 16)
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
  // Keep these in the same skinned draw as the rest of the face.
  const mouth = joint(head), tongue = joint(head)
  mouth.name = 'Mouth'
  tongue.name = 'Tongue'
  oval(mouth, ink, 0, 0, 0, 1.49, 1.2, 0.34, 0, 12)
  oval(tongue, 0xff8095, 0, -0.65, 0, 1.04, 1.28, 0.38, 0, 12)
  line(tongue, 0xbd526c, 0.065, [0, -0.09, 0.38], [0, -1.17, 0.38])
  return { torso, head, ears, lids, legs, tail, heart, mouth, tongue }
}

function alignLeg(thigh, shin, foot) {
  const hip = thigh.position, knee = shin.position, paw = foot.position
  thigh.scale.y = hip.distanceTo(knee) / 8
  thigh.rotation.x = Math.atan2(hip.z - knee.z, hip.y - knee.y)
  shin.scale.y = knee.distanceTo(paw) / 8
  shin.rotation.x = Math.atan2(knee.z - paw.z, knee.y - paw.y)
}

function poseLegs(legs, walk, sit, phase, desk, leap, scurry, bend, stretch, planted) {
  for (const { side, front, thigh, shin, foot } of legs) {
    // Diagonal pairs alternate. Only lift a paw on its return stroke.
    const a = phase + (side > 0 ? PI : 0) + (front ? 0 : PI + 0.46)
    const lift = planted ? 0 : Math.max(0, sin(a)) * walk * (1 - leap) * (1 - bend)
    const stride = planted ? 0 : -cos(a) * (7.7 + 1.6 * scurry) * walk * (1 - leap)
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
    foot.rotation.set(-lift * 0.3, 0, 0)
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
function sleepingPaws(legs, breath, time, love, tucked = false) {
  for (const { side, front, thigh, shin, foot } of legs) {
    const x = side * (front ? 4.5 : 6.6)
    const rise = 0.3 * breath
    if (front) {
      const curl = 0.5 * love + 0.74 * Math.max(0, cos(time * 0.66 + side * PI / 2)) ** 22
      // Keep the elbow low so the wrist can curl without collapsing the forearm.
      // Shadow can reach farther in the hammock, just short of his cheek.
      const wristZ = (tucked ? 3.1 : 6.4) + 0.65 * side - 1.1 * curl
      thigh.position.set(x, 10, 8)
      shin.position.set(x, 16.2 + rise, tucked ? 0.6 : 2.2)
      foot.position.set(x, 21.4 + rise + 0.86 * curl, wristZ)
      // Roll the pads up around the toe axis (+Z), then flex at the wrist.
      foot.rotation.set(-0.56 - 0.34 * curl, -side * 0.14, side * (PI - 0.1))
    } else {
      thigh.position.set(x, 10, -9)
      shin.position.set(x, 17 + rise, -5)
      foot.position.set(x, 19 + rise, -13 + side)
      foot.rotation.set(-2.7, side * 0.2, 0.1 * side)
    }
    alignLeg(thigh, shin, foot)
  }
}

// Bone transforms stay local to the cat. The arms own the world transform,
// so a head turn or lick never pushes the body out of the player's hands.
function cradle({ torso, head, legs, tail, ears, lids, heart }, t, age, root, eye) {
  const breath = sin(t * 2.26)
  const cycle = age % 4.6
  const lick = Math.max(0, sin((cycle - 0.6) * 15)) ** 2 *
    smoothstep(cycle, 0.5, 0.68) * (1 - smoothstep(cycle, 1.18, 1.32))
  torso.position.y = 10.1 + 0.19 * breath
  torso.rotation.set(-0.08, 0, PI - 0.27 + 0.038 * breath)
  torso.scale.y = 1 + 0.018 * breath
  sleepingPaws(legs, breath, t, lick, true)
  head.position.set(1.35 + 0.52 * lick, 16.3 + 0.24 * breath + 0.48 * lick, 15.4)
  // The player can raise the cat to eye level or look down at her.
  // Resolve the gaze relative to the cat's head, not the center of the arms.
  let pitch = -0.96, yaw = 1.95
  if (eye) {
    const dx = eye.x - root.position.x, dz = eye.z - root.position.z
    const c = cos(root.rotation.y), s = sin(root.rotation.y), unit = 0.01 * root.scale.x
    const x = c * dx - s * dz - unit * head.position.x
    const y = eye.y - root.position.y - unit * head.position.y
    const z = s * dx + c * dz - unit * head.position.z
    const settle = smoothstep(age, 0.24, 0.48)
    pitch = lerp(pitch, clamp(-Math.atan2(y, Math.hypot(x, z)), -1.18, -0.42), settle)
    yaw = lerp(yaw, clamp(Math.atan2(x, z), 1.74, 2.26), settle)
  }
  head.rotation.set(pitch + 0.045 * sin(t * 2.1) + 0.075 * lick,
    yaw + 0.077 * sin(t * 1.24), 1.14 + 0.085 * sin(t * 1.66), 'YXZ')
  const blink = smoothstep(cos(age * 1.75 - 3.9), 0.953, 0.999)
  lids.scale.y = Math.max(0.003, 1 - Math.max(blink, lick * 0.72))
  for (let i = 0; i < 2; i++) {
    const twitch = Math.max(0, cos(t * 1.6 + i * 3.14)) ** 40
    ears[i].rotation.set(0, 0.25 * twitch, (1 - i * 2) * (0.19 + 0.22 * twitch))
  }
  // Wrap the tail along the flank so it stays on the forearm.
  let x = 0, y = 9, z = -14
  for (let i = 0; i < tail.length; i++) {
    const yaw = -0.2 - Math.min(0.48 * i, 3.08) + smoothstep(i, 7, 11) * 0.21 * sin(3 * t - i * 0.38)
    const tilt = i < 4 ? -0.19 : 0.12 + 0.06 * sin(t + i * 0.24)
    tail[i].position.set(x, y, z)
    tail[i].rotation.set(tilt, yaw, 0, 'YXZ')
    x -= 2.9 * sin(yaw) * cos(tilt)
    y += 2.9 * sin(tilt)
    z -= 2.9 * cos(yaw) * cos(tilt)
  }
  heart.position.copy(head.position)
  heart.scale.setScalar(0.001)
  return lick
}

// Sample the actual pose (even midway through a blink or a stride) once,
// then ease toward live animation without copying bones every frame.
function poseBlend(bones, duration = 0.32) {
  const from = bones.map(bone => ({
    position: bone.position.clone(), scale: bone.scale.clone(), rotation: bone.quaternion.clone(),
  }))
  let age = 0
  return dt => {
    age += dt
    const weight = 1 - smoothstep(age, 0, duration)
    if (!weight) return true
    for (let i = 0; i < bones.length; i++) {
      bones[i].position.lerp(from[i].position, weight)
      bones[i].scale.lerp(from[i].scale, weight)
      bones[i].quaternion.slerp(from[i].rotation, weight)
    }
    return false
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

function makeCat(id, material, contact, random, pocket, bedroomPocket, reserve, indicesFor) {
  const root = new THREE.Group()
  const others = []
  const { name, size, width, tilt: headTilt, ear: earAngle } = coats[id]
  root.name = name
  root.scale.setScalar(size)
  const watching = id === 0,
    onIsland = id === 1,
    bellyUp = id === 3
  const rig = buildRig(material, indicesFor)
  const parts = sculpt(rig, id)
  const { torso, head, ears, lids, legs, tail, heart, mouth, tongue } = parts
  const { bones, setDetail } = rig.finish(root)
  head.scale.x = width
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.64), id === 2 ? contact : contact.clone())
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
  const home = move
    ? { position: new THREE.Vector3(-0.87, 0, 2.76), yaw: Math.atan2(-1.48 + 0.87, 2.18 - 2.76) }
    : { position: root.position.clone(), yaw: root.rotation.y }
  const homeShadow = shadow.scale.clone()
  let reservation = null
  function occupy(position) {
    if (reservation === position) return
    reserve(id, reservation, position)
    reservation = position
  }
  const landing = { walk: 1, sit: 0, phase: 0, planted: true, leap: 0, bend: 0 }
  let impact = 0
  let held = false, lowering = false, carriedTime = 0, returning = null, blend = null, grounded = true
  let meowAge = 1, meowDuration = 0.56
  let sincePet = Infinity,
    scratchTime = 0,
    love = 0,
    startLove = 0,
    heartLift = 0,
    gaze = watching ? 0.82 : 0,
    elevation = watching ? -0.3 : 0
  function pet() {
    setDetail()
    // Continue from the current pose on a repeat tap.
    startLove = love
    sincePet = 0
  }
  function carry() {
    if (held || returning || !grounded) return false
    setDetail()
    held = true
    carriedTime = 0
    sincePet = Infinity
    shadow.visible = false
    blend = poseBlend(bones)
    return true
  }
  // The arms continue to own the root through the descent, but the cat
  // turns upright in the air, ready to land paws first.
  function lower(placing) {
    if (!held || lowering) return false
    lowering = true
    if (placing) occupy(placing)
    blend = poseBlend(bones, 0.23)
    landing.leap = landing.bend = 0
    shadow.scale.set(1, 1, 1)
    return true
  }
  function contactShadow(surface, pitch, weight = 1) {
    const offset = (surface + 0.004 - root.position.y) / size
    shadow.position.set(0, offset * cos(pitch), -offset * sin(pitch))
    shadow.rotation.x = -PI / 2 - pitch
    shadow.material.opacity = weight * (1 - smoothstep(root.position.y - surface, 0, 0.32))
    shadow.visible = shadow.material.opacity > 0
  }
  function flight(t, pitch, surface) {
    if (!lowering) return
    // Tuck early, then reach down with all four paws before contact.
    landing.leap = smoothstep(t, 0, 0.33) * (1 - smoothstep(t, 0.47, 0.93))
    landing.bend = 0.68 * (1 - smoothstep(t, 0, 0.24))
    contactShadow(surface, pitch, smoothstep(t, 0.58, 0.94))
  }
  function release(route) {
    if (!held || typeof route !== 'function') return false
    impact = lowering ? 0.15 : 0
    held = lowering = false
    occupy(null)
    returning = route
    if (!impact) blend = poseBlend(bones)
    return true
  }
  function travel(dt) {
    if (returning) {
      if (impact > 0) {
        impact = Math.max(0, impact - dt)
        landing.leap = 0
        landing.bend = 0.92 * sin(PI * impact / 0.15)
        contactShadow(root.position.y, 0)
        return landing
      }
      const pose = returning(dt, love)
      occupy(pose.done ? null : returning.landing ?? null)
      if (!pose.done) {
        contactShadow(pose.surface ?? root.position.y, pose.pitch ?? 0)
        return pose
      }
      returning = null
      blend = poseBlend(bones)
      root.position.copy(home.position)
      root.rotation.set(0, home.yaw, 0, 'YXZ')
      shadow.visible = true
      shadow.material.opacity = 1
      shadow.rotation.x = -PI / 2
      shadow.position.set(0, 0.003, 0)
      shadow.scale.copy(homeShadow)
      if (move) {
        move.reset()
        return move(root, 0)
      }
    }
    return move ? move(root, dt, love, others) : { walk: 0, sit: onIsland ? 1 : 0, phase: 0 }
  }
  function update(time, dt = 0, eye) {
    sincePet += dt
    const t = time + id * 4.41
    love = lerp(startLove, 1, smoothstep(sincePet, 0, 0.24)) * (1 - smoothstep(sincePet, 1.18, 1.93))
    let lick = 0
    if (lowering) {
      animate(time, dt, eye, t, landing)
    } else if (held) {
      carriedTime += dt
      lick = cradle(parts, t, carriedTime, root, eye)
    } else {
      const pose = travel(dt)
      grounded = !move || (root.position.y < 0.05 && !pose.leap)
      animate(time, dt, eye, t, pose)
      if (pose === landing && !impact) blend = poseBlend(bones, 0.16)
    }
    meowAge = Math.min(1, meowAge + dt / meowDuration)
    const open = smoothstep(meowAge, 0, 0.19) * (1 - smoothstep(meowAge, 0.59, 1))
    const jaw = Math.max(open, 0.53 * lick)
    mouth.position.set(0, -3 - 0.67 * jaw, 9.29)
    mouth.scale.setScalar(Math.max(0.001, jaw))
    tongue.position.set(0, -3.14 - 0.64 * open, 9.54 + 0.76 * lick)
    tongue.scale.setScalar(Math.max(0.001, lick, 0.39 * open))
    if (blend?.(dt)) blend = null
    setDetail(held || love > 0 ? null : eye)
  }
  function animate(time, dt, eye, t, pose) {
    const atHome = !lowering && !returning
    const watching = id === 0 && atHome
    const onIsland = id === 1 && atHome
    const bellyUp = id === 3 && atHome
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
    } = pose
    if (thanks) pet()
    scratchTime = scratch > 0 ? scratchTime + dt : 0
    const rest = 1 - walk - sit
    const sleep = watching ? 0 : bellyUp ? 1 : rest * smoothstep(sin(t * 0.39), -0.88, -0.29) * (1 - love) * (1 - stretch)
    const breath = sin(t * (bellyUp ? 1.63 : 2.68 - id * 0.12))
    const bob = (0.53 + scurry * 0.32) * walk * sin(phase * 2) * (1 - leap)
    torso.position.y = lerp(9.1 + 8.65 * walk + 4.86 * sit + bob - bend * 2.2, 13.74, stretch) + 0.19 * breath
    torso.rotation.set(lerp(-0.49 * sit + bend * 0.055, 0.405, stretch), 0, bellyUp ? PI - 0.15 : 0)
    torso.scale.y = 1 + 0.018 * breath
    if (bellyUp) sleepingPaws(legs, breath, time, love)
    else poseLegs(legs, walk, sit, phase, watching, leap, scurry, bend, stretch, pose.planted)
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
    }
    // Snowball follows the keys, lifting her head just after the typist pauses.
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
    home,
    others,
    update,
    carry,
    lower,
    flight,
    release,
    get held() { return held },
    get returning() { return !!returning },
    get canCarry() { return !held && !returning && grounded },
    meow(seconds = 0.56) {
      meowAge = 0
      meowDuration = clamp(seconds, 0.2, 2)
    },
    hammock: watching || bellyUp,
    get reacting() { return love > 0 },
    pet,
  }
}

export function createCats(scene, random = Math.random, pocket, bedroomPocket) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  // Every vertex belongs to exactly one joint. Avoid fetching the three
  // zero-weight bone matrices and blending four transforms per vertex.
  // Retain the standard attributes for CPU picking and pose inspection.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <skinbase_vertex>', 'mat4 joint = getBoneMatrix(skinIndex.x);')
      .replace('#include <skinnormal_vertex>', `
        mat4 skinMatrix = bindMatrixInverse * joint * bindMatrix;
        objectNormal = (skinMatrix * vec4(objectNormal, 0.)).xyz;
      `)
      .replace('#include <skinning_vertex>', `
        vec4 skinVertex = bindMatrix * vec4(transformed, 1.);
        transformed = (bindMatrixInverse * (joint * skinVertex)).xyz;
      `)
  }
  const contact = shadowMaterial()
  const indicesFor = catIndices()
  const cats = coats.map((_, id) => makeCat(id, material, contact, random, pocket, bedroomPocket, reserve, indicesFor))
  // Active return routes keep their array. Protect both the cat taking
  // off and her landing spot until she has all four paws on the ground.
  function reserve(id, previous, next) {
    for (const [index, cat] of cats.entries()) {
      if (index === id) continue
      if (previous) cat.others.splice(cat.others.indexOf(previous), 1)
      if (next) cat.others.push(next)
    }
  }
  for (const cat of cats) {
    for (const other of cats) if (other !== cat) cat.others.push(other.root.position)
    scene.add(cat.root)
  }
  return {
    cats,
    update(time, dt, eye) {
      for (const cat of cats) cat.update(time, dt, eye)
    },
  }
}
