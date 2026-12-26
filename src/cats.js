import * as THREE from 'three'
import { bindExpression, fitPearl, irisPixels, irisTextures, pearlCoat } from './pearlCats.js'
import { hammocks } from './hammocks.js'
import { islandCat, islandSeat, typingActivity } from './island.js'
import { createRoamer } from './roaming.js'
import { appendCatRanges, installCatPicking } from './catPicking.js'
import { catDetail, catIndices } from './catLod.js'
import { coatMap, furCards, shadeFur } from './catFur.js'
import { registerTextures } from './disposeRooms.js'

const { sin, cos, PI } = Math
const { lerp, smoothstep, clamp } = THREE.MathUtils

const coats = ['Ninja','Snowball','Loki','Shadow'].map(pearlCoat)

// Model in centimetres. Each part uses a single rigid bone, so the face,
// limbs, moving tail and pet reaction share one draw. The irises share a second draw.
function catSkeleton() {
  const bones = []
  function joint(parent) {
    const j = new THREE.Bone()
    j.userData.index = bones.length
    bones.push(j)
    parent?.add(j)
    return j
  }

  const torso = joint(), head = joint(), lids = joint(head), heart = joint()
  const ears = [joint(head),joint(head)], legs = []
  for (const front of [true, false]) {
    for (const side of [-1, 1]) legs.push({ front, side, thigh:joint(), shin:joint(), foot:joint() })
  }
  const tail = Array.from({ length:12 }, () => joint())
  const mouth = joint(head), tongue = joint(head)
  mouth.name = 'Mouth'
  tongue.name = 'Tongue'
  return { bones, torso, head, ears, lids, legs, tail, heart, mouth, tongue }
}

function buildRig(indicesFor, shapes) {
  const surfaces = [], spheres = [], parts = [], tufts = []
  let vertexCount = 0, indexCount = 0
  const color = new THREE.Color()
  function add(bone, paint, shape, jaw) {
    const pos = shape.attributes.position
    const offset = vertexCount
    const count = shape.index?.count ?? pos.count
    if (shape instanceof THREE.SphereGeometry) {
      const { widthSegments: width, heightSegments } = shape.parameters
      const height = Math.floor(heightSegments)
      spheres.push({ start: indexCount, count, offset, width, height })
    }
    for (const grid of shape.userData.grids ?? []) {
      spheres.push({ ...grid, start:indexCount+grid.start, offset:offset+grid.offset })
    }
    const joint = bone.userData.index
    appendCatRanges(parts, joint, indexCount, shape, count, jaw)
    surfaces.push({ shape, paint, bone: joint, start: indexCount, count })
    indexCount += count
    vertexCount += pos.count
    return offset
  }

  // Allocate the final packed arrays once. The immutable shapes can share
  // positions and indices even where two paws have different coats.
  function pack(solidCount) {
    const vertices = new Float32Array(vertexCount*3)
    const normals = new Int16Array(vertexCount*3)
    const colors = new Uint16Array(vertexCount*3)
    const triangles = new Uint16Array(indexCount)
    const joints = new Uint8Array(vertexCount)
    let offset = 0
    for (let k=0;k<surfaces.length;k++) {
      const {shape, paint, bone, start, count} = surfaces[k]
      const {position,normal,color:tint} = shape.attributes
      const n = position.count, ix = shape.index?.array
      for (let i=0;i<count;i++) triangles[start+i] = offset+(ix ? ix[i] : i)
      vertices.set(position.array,offset*3)
      joints.fill(bone,offset,offset+n)
      const procedural = typeof paint === 'function'
      if (!procedural && paint !== null) color.set(paint)
      for (let i=0;i<n*3;i+=3) {
        if (paint===null) color.fromArray(tint.array,i)
        else if (procedural) color.set(paint(position.array[i],position.array[i+1],position.array[i+2]))
        const j = offset*3+i
        for (let c=0;c<3;c++) normals[j+c] = Math.round(normal.array[i+c]*32767)
        colors[j] = Math.round(Math.min(1,color.r)*65535)
        colors[j+1] = Math.round(Math.min(1,color.g)*65535)
        colors[j+2] = Math.round(Math.min(1,color.b)*65535)
      }
      offset += n
    }
    return { vertices, colors, normals, ...indicesFor(triangles, spheres, joints, solidCount) }
  }

  function oval(bone, paint, x, y, z, w, h, d, angle = 0, detail = 8) {
    const key = [x,y,z,w,h,d,angle,detail].join(',')
    if (!shapes.has(key)) {
      const geo = new THREE.SphereGeometry(1, detail, Math.max(5, detail / 2))
      shapes.set(key,geo.scale(w,h,d).rotateZ(angle).translate(x,y,z))
    }
    add(bone,paint,shapes.get(key))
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

  function fringe(bone, paint, surface, region) {
    tufts.push({ bone, paint, surface, region })
  }

  function finish(face) {
    const solidCount = indexCount, furStart = vertexCount
    tufts.sort((a,b)=>a.bone.userData.index-b.bone.userData.index)
    for (const {bone,paint,surface,region} of tufts) furCards(add,bone,paint,surface,region)
    return { ...pack(solidCount), face, parts, furStart }
  }
  return { add, oval, line, fringe, finish, shapes }
}

function sculpt(rig, id, { torso, head, ears, legs, tail, heart, mouth, tongue }) {
  const { add, oval, line, shapes } = rig
  const { fur:base, bib, stripes, socks } = coats[id]
  const ninja = id === 0, snowball = id === 1, loki = id === 2
  const gray = new THREE.Color(base).multiplyScalar(1.1)
  const cream = new THREE.Color(bib), stripeGray = new THREE.Color(0x403837)
  const fur = new THREE.Color()
  // Project the carrier's sock boundaries onto moving wrist and foot bones.
  const mixFur = (x,y,z,whiteWeight,stripe=0) => fur.copy(gray)
    .lerp(stripeGray, stripe*stripes)
    .lerp(cream, smoothstep(whiteWeight+.16*sin(x*2.1+y*1.8+z*2.5),-.7,.7))
  const legStripe = (y,z) => .73*smoothstep(cos((y-.1*z)*2.3),.3,1)
  for (const { front, side, thigh, shin, foot } of legs) {
    const bars = (x,y,z) => mixFur(x,y,z,-100,legStripe(y,z))
    const cuff = (x,y,z) => mixFur(x,y,z,
      loki ? -100 : -y - (front ? (socks-92)*.113 + side*.32 : ninja ? 4.2 : 6.8) + .21*x,
      legStripe(y,z))
    const paw = loki ? base : bib
    oval(thigh, bars, 0, -4, 0, front ? 3.25 : (ninja || loki ? 5.25 : 4.85), 7.5, front ? 3.53 : 5.51, 0, 16)
    oval(shin, cuff, 0, -4, 0, 2.87, 6.1, 2.88, 0, 20)
    oval(foot, snowball && front ? (x, y, z) => mixFur(x, y, z, z - 0.45 - 0.26 * Math.abs(x)) : paw, 0, 0.1, -0.13, 3.28, 2.36, 3.88, 0, 20)
    const pad = loki ? 0x79605f : 0xd7979a
    // Four digital pads curve around a lobed palm. The small, separate
    // carpal pad belongs on the foreleg, above the bending wrist.
    if (front) oval(shin, pad, 0, -4.65, -2.76, 0.59, 0.72, 0.28, 0, 6)
    oval(foot, pad, 0, -2.16, 0.02, 1.26, 0.52, 1.11)
    for (const sign of [-1, 1]) {
      oval(foot, pad, sign * 0.79, -2.06, -0.73, 0.97, 0.51, 0.89, 0, 7)
      for (const outer of [false, true]) {
        const x = sign * (outer ? 1.99 : 0.69), z = outer ? 2.41 : 3.1
        oval(foot, paw, x, -0.2, z, 1.09, 1.68, 1.37)
        oval(foot, pad, x, -1.8, z - 0.54, 0.57, 0.36, 0.76, 0, 7)
      }
    }
  }
  for (const [i,bone] of tail.entries()) {
    const color = (x, y, z) => mixFur(x, y, z, -100, Math.max(i === 11 ? .95 : 0,.88*smoothstep(cos((i-z/2.9)*55/12),-.2,.6)))
    const radius = ninja ? 2.42 - i * 0.08 : 2.58 - i * 0.065
    const key = 'tail:' + radius
    if (!shapes.has(key)) {
      const band = new THREE.CylinderGeometry(radius - 0.065, radius, 2.9, 16)
      shapes.set(key, band.rotateX(-PI / 2).translate(0, 0, -1.45))
    }
    const band = shapes.get(key)
    add(bone, color, band)
    oval(bone, color, 0, 0, -2.9, radius - 0.06, radius - 0.06, radius, 0, 12)
    rig.fringe(bone, color, band, 'tail')
  }

  // Small pixel heart only shown during a pet.
  const pattern = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000']
  pattern.forEach((row, y) =>
    [...row].forEach((bit, x) => {
      if (bit === '0') return
      const key = 'heart:' + (y * 7 + x)
      if (!shapes.has(key)) {
        const pixel = new THREE.BoxGeometry(1.24, 1.24, 1.2)
        shapes.set(key, pixel.translate((x - 3) * 1.2, (3 - y) * 1.2, 0))
      }
      add(heart, x === 1 && y === 1 ? 0xffcaca : 0xff4169, shapes.get(key))
    }),
  )
  // Keep these in the same skinned draw as the rest of the face.
  const face = fitPearl(rig,coats[id],torso,head,ears,mouth)
  oval(tongue, 0xff8095, 0, -0.65, 0, 1.04, 1.28, 0.38, 0, 12)
  line(tongue, 0xbd526c, 0.065, [0, -0.09, 0.38], [0, -1.17, 0.38])
  return rig.finish(face)
}

// Typed arrays keep their shared identity across one IndexedDB record.
// Reuse the same GPU attributes too, without sharing the mutable poses.
function bindRig(parent, material, attributes, { bones }, data) {
  const { vertices, colors, normals, full, distant, skinIndex, skinWeight, parts, furStart } = data
  function shared(array, size = 1, normalized = false) {
    if (!attributes.has(array)) attributes.set(array, new THREE.BufferAttribute(array, size, normalized))
    return attributes.get(array)
  }
  const geo = new THREE.BufferGeometry()
  geo.setIndex(shared(full))
  geo.setAttribute('position', new THREE.BufferAttribute(vertices,3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors,3,true))
  geo.setAttribute('skinIndex', shared(skinIndex,4))
  geo.setAttribute('skinWeight', shared(skinWeight,4,true))
  geo.setAttribute('normal', new THREE.BufferAttribute(normals,3,true))
  material.userData.furStart = furStart
  const mesh = new THREE.SkinnedMesh(geo, material)
  registerTextures(mesh, coatMap)
  for (const bone of bones) if (!bone.parent) mesh.add(bone)
  mesh.bind(new THREE.Skeleton(bones))
  mesh.scale.setScalar(0.01)
  // Conservative across all the poses, including an upright tail.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 18, 0), 56)
  const markJaw = installCatPicking(mesh, parts)
  parent.add(mesh)
  return { position:geo.attributes.position, markJaw, setDetail:catDetail(mesh, shared(distant)) }
}

function alignLeg(thigh, shin, foot) {
  const hip = thigh.position, knee = shin.position, paw = foot.position
  thigh.scale.y = hip.distanceTo(knee) / 8
  thigh.rotation.x = Math.atan2(hip.z - knee.z, hip.y - knee.y)
  shin.scale.y = knee.distanceTo(paw) / 8
  shin.rotation.set(Math.atan2(knee.z - paw.z, knee.y - paw.y), 0, 0)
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
    // The toe tips extend 3.77 cm past the ankle at this pitch.
    paw.z = lerp(paw.z, reach - 3.77 - 2.1 * pull, weight) + 2.8 * sin(PI * weight)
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
    const x = side * (front ? 5.26 : 6.6)
    const rise = 0.3 * breath
    if (front) {
      const curl = 0.5 * love + 0.74 * Math.max(0, cos(time * 0.66 + side * PI / 2)) ** 22
      // Keep the elbow low so the wrist can curl without collapsing the forearm.
      // Shadow can reach farther in the hammock, just short of his cheek.
      const wristZ = (tucked ? 2.33 : 4.4) + 0.42 * side - 0.96 * curl
      thigh.position.set(x, 10, 8)
      shin.position.set(x, 15.6 + rise, tucked ? -0.7 : 0.82)
      foot.position.set(x, 22.4 + rise + 0.86 * curl, wristZ)
      // +X is the exposed flank. Roll the palms out of the chest and
      // toward that side, with the toes pointing back toward the chin.
      const flex = tucked ? 0.17 * curl : Math.min(0.29, 0.37 * curl)
      foot.rotation.set(-0.46 - flex, -0.2 + side * 0.04, PI - (tucked ? 0.68 : 0.97) + side * 0.08)
    } else {
      thigh.position.set(x, 10, -9)
      shin.position.set(x, 17 + rise, -5)
      foot.position.set(x, 17.3 + rise, -14.45 + side)
      // Relax the ankles so the rear toes lead and the soles face away.
      foot.rotation.set(-2.71 + 0.05 * side, 0.49 + 0.06 * side, -2.58 + 0.04 * side)
    }
    alignLeg(thigh, shin, foot)
    // Roll around the forearm axis, keeping its carpal pad behind the palm.
    if (front) shin.rotation.y = tucked ? -2.35 : -2.15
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
    const horizontal = cos(tilt)
    x -= 2.9 * sin(yaw) * horizontal
    y += 2.9 * sin(tilt)
    z -= 2.9 * cos(yaw) * horizontal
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

function makeCat(id, material, contact, random, pocket, bedroomPocket, reserve, shared, parts, model) {
  const root = new THREE.Group()
  const others = []
  const { name, size, tilt: headTilt, ear: earAngle } = coats[id]
  root.name = name
  root.scale.setScalar(size)
  const watching = id === 0,
    onIsland = id === 1,
    bellyUp = id === 3
  const { bones, torso, head, ears, lids, legs, tail, heart, mouth, tongue } = parts
  const expression = bindExpression(head, shared.irises[coats[id].index], model.face)
  const { setDetail, position, markJaw } = bindRig(root, material, shared.attributes, parts, model)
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
  const idle = { walk: 0, sit: onIsland ? 1 : 0, phase: 0 }
  let idleLegs = false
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
    finishPose()
    idleLegs = false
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
    return move ? move(root, dt, love, others) : idle
  }
  // Movement and gaze continue off screen. A mirror or the main camera
  // can expose a cat this frame, so resolve its latest pose before the
  // first matrix pass. The roamer reuses one sample until the next tick.
  let pending = null, lastPose = -Infinity, skipped = 0
  function finishPose() {
    if (!pending) return
    const t = lastPose + id * 4.41
    animate(lastPose, 0, null, t, pending)
    expression(t, 1 - lids.scale.y, 0, position, markJaw)
    pending = null
  }
  const updateWorld = root.updateMatrixWorld
  root.updateMatrixWorld = function (force) {
    finishPose()
    updateWorld.call(this, force)
  }
  function update(time, dt = 0, eye, low, balanced, paced, deskGaze, sweeping) {
    const rate = paced ? 12 : 24
    // Stagger distant resting poses. Keep contact, travel and reactions
    // at input rate, and integrate the full elapsed time for gaze easing.
    if ((low || balanced) && eye && !move && !held && !returning && !lowering && !blend &&
        !love && !heartLift && meowAge === 1 && sincePet > 2 &&
        root.position.distanceToSquared(eye) > 3.5**2 &&
        Math.floor(time*rate + id*.29) === Math.floor(lastPose*rate + id*.29)) {
      root.userData.reusePose = !pending
      skipped += dt
      return
    }
    root.userData.reusePose = false
    pending = null
    lastPose = time
    dt += skipped
    skipped = 0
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
      const defer = !root.visible && !returning && !blend && !love && !heartLift &&
        meowAge === 1 && !pose.scratch && !pose.thanks
      animate(time, dt, eye, t, pose, defer)
      if (defer) {
        setDetail(eye, low, balanced, deskGaze, sweeping)
        return
      }
      if (pose === landing && !impact) blend = poseBlend(bones, 0.16)
    }
    meowAge = Math.min(1, meowAge + dt / meowDuration)
    const open = smoothstep(meowAge, 0, 0.19) * (1 - smoothstep(meowAge, 0.59, 1))
    const jaw = Math.max(open, 0.53 * lick)
    mouth.position.set(0, -4.34, 8.4)
    mouth.scale.setScalar(Math.max(0.001, jaw))
    tongue.position.set(0, -4.38 - 0.47 * open, 8.75 + 0.92 * lick)
    tongue.scale.setScalar(Math.max(0.001, lick, 0.39 * open))
    if (blend?.(dt)) blend = null
    expression(t,1-lids.scale.y,jaw,position,markJaw)
    setDetail(held || love > 0 ? null : eye, low, balanced, returning || lowering ? null : deskGaze, sweeping)
  }
  function animate(time, dt, eye, t, pose, defer = false) {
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
    head.position.set(
      0,
      lerp(14.6 + 7.9 * walk + 10.62 * sit - 2.65 * sleep + bob + 2.28 * love - bend * 2.8, 12.1, stretch) + 0.23 * breath,
      lerp(14.35 - sit * 2.9, 16.35, stretch),
    )
    if (scratch) {
      head.position.y += 2.2 * scratch
      head.position.x = 0.68 * scratch * sin(scratchTime * 4 * PI)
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
    if (defer) {
      pending = pose
      return
    }
    torso.position.y = lerp(9.1 + 8.65 * walk + 4.86 * sit + bob - bend * 2.2, 13.74, stretch) + 0.19 * breath
    torso.rotation.set(lerp(-0.49 * sit + bend * 0.055, 0.405, stretch), 0, bellyUp ? PI - 0.15 : 0)
    torso.scale.y = 1 + 0.018 * breath
    // The hammock watcher and island sitter have fixed paw contacts. A
    // carry or return blend writes these bones, so solve again on landing.
    const fixed = pose === idle && !bellyUp && !blend
    if (bellyUp) sleepingPaws(legs, breath, time, love)
    else if (!fixed || !idleLegs)
      poseLegs(legs, walk, sit, phase, watching, leap, scurry, bend, stretch, pose.planted)
    idleLegs = fixed
    if (scratch) {
      scratchPaws(legs, scratch, scratchReach / (0.01 * size), scratchTime)
      torso.rotation.z = -0.03 * scratch * sin(scratchTime * 4 * PI)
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
      head.position.set(0.6, 11.8 + 0.18 * breath, 15.3)
      head.rotation.set(-0.54 + 0.025 * breath, 1.78, 1.24 + 0.08 * love, 'YXZ')
    }
    for (let i = 0; i < ears.length; i++) {
      const ear = ears[i], s = i * 2 - 1
      const twitch = Math.max(0, sin(t * 1.31 + i * 3)) ** 50
      ear.position.set(5.04 * s, 3.5, .14)
      ear.rotation.set(ear.rotation.x, s * (0.28 * twitch + 0.36 * love) - 0.16 * gaze,
        -s * (earAngle + 0.21 * sleep + 0.27 * twitch + 0.34 * love))
    }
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
      const tip = i <= 7 ? 0 : smoothstep(i, 7, 11) * sin(t * 4 - i * 0.48) * (0.06 + love * 0.24)
      const yaw = lerp(curl + 0.057 * wave, 0.24 * wave, raised) + tip
      const low = i < 6 ? -0.51 + i * 0.084 : -0.02
      const high = i < 7 ? 0.78 + 0.133 * i : 1.58 - (i - 6) * 0.21
      const tilt = lerp(low, high, raised) + 0.05 * (wave + 1) * love
      part.position.set(x, y, z)
      part.rotation.set(tilt, yaw, 0, 'YXZ')
      const horizontal = cos(tilt)
      x -= 2.9 * sin(yaw) * horizontal
      y += 2.9 * sin(tilt)
      z -= 2.9 * cos(yaw) * horizontal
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

export function createCats(scene, random = Math.random, pocket, bedroomPocket, cache) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side:THREE.DoubleSide })
  // Every vertex belongs to exactly one joint. Avoid fetching the three
  // zero-weight bone matrices and blending four transforms per vertex.
  // Retain the standard attributes for CPU picking and pose inspection.
  material.onBeforeCompile = shader => {
    shadeFur(shader, material.userData.furStart)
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
  const rigs = coats.map(catSkeleton)
  let data = cache?.data
  if (!data) {
    const indices = catIndices(), shapes = new Map()
    data = { pixels:irisPixels(), models:rigs.map((rig,id) => sculpt(buildRig(indices,shapes), id, rig)) }
    // put() snapshots the neutral face before a meow can edit its vertices.
    cache?.save(data)
  }
  const shared = { attributes:new Map(), irises:irisTextures(data.pixels) }
  const cats = rigs.map((rig,id) => makeCat(id, material, contact, random, pocket, bedroomPocket,
    reserve, shared, rig, data.models[id]))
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
    update(time, dt, eye, low, balanced, deskGaze, sweeping) {
      const paced = scene.userData.tier === 0 && scene.userData.constrained
      for (const cat of cats) cat.update(time, dt, eye, low, balanced, paced, cat.hammock ? deskGaze : null, sweeping)
    },
  }
}
