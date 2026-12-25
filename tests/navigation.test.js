import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { facingCloset, layout } from '../src/entryLayout.js'
import { bed, bedroom, bedroomDesk, bedside } from '../src/bedroomLayout.js'
import { createInterior } from '../src/interior.js'
import { tubTravel } from '../src/tub.js'
import { advanceGait, atCouch, atFrontDoor, deskChair, deskPrompt, movePlayer, nearbyRest, restSpots, steer, stepLength, walkSpeed } from '../src/navigation.js'
import { hammockPost } from '../src/hammocks.js'

const apartment = new THREE.Scene()
const obstacles = [
  ...createInterior(apartment),
  hammockPost,
  { x: 0, z: 0.6, w: 2.1, d: 0.84 }, // standing desk
  deskChair,
]
const spawn = () => ({ x: 0.76, z: 2.02 })
const radius = 0.2

test('small touches are stationary and diagonal travel has a circular speed limit', () => {
  for (const radius of [26, 30, 35]) {
    const stick = { radius }
    let previous = 0
    for (let i = 0; i <= 125; i++) {
      steer(stick, 0.6 * radius * i / 100, -0.8 * radius * i / 100)
      const speed = Math.hypot(stick.x, stick.y)
      assert.ok(speed >= previous - 1e-9 && speed <= 1 + 1e-9)
      if (i < 16) assert.equal(speed, 0)
      if (i >= 100) assert.ok(Math.abs(speed - 1) < 1e-9)
      assert.ok(Math.abs(4 * stick.x + 3 * stick.y) < 1e-9)
      previous = speed
    }
  }
})

test('cadence follows travel across frame rates and ends at the last real footfall', () => {
  for (const hz of [15, 30, 60, 120]) {
    const gait = { steps: 0, pace: 0, stride: 0 }
    for (let i = 0; i < hz; i++) advanceGait(gait, walkSpeed / hz, 1 / hz)
    assert.ok(Math.abs(gait.steps * stepLength - walkSpeed) < 1e-7)
    const contacts = gait.steps
    for (let i = 0; i < hz; i++) advanceGait(gait, 0, 1 / hz)
    assert.equal(gait.steps, contacts)
    assert.ok(gait.pace < 1e-6 && gait.stride < 1e-6)
  }
})

function at(player, x, z, label) {
  const error = Math.hypot(player.x - x, player.z - z)
  assert.ok(error < 1e-5, `${label}: expected (${x}, ${z}), got (${player.x}, ${player.z})`)
}

function walk(player, dx, dz, steps) {
  for (let i = 0; i < steps; i++) movePlayer(player, dx / steps, dz / steps, obstacles)
}

function followRoute(route) {
  const player = spawn()
  for (const [x, z] of route) {
    const dx = x - player.x,
      dz = z - player.z
    walk(player, dx, dz, Math.ceil(Math.hypot(dx, dz) / 0.03))
    at(player, x, z, 'walking route')
  }
}

test('the living room, bedroom and both kitchen aisles connect to the chair', () => {
  followRoute([
    [0.76, 2.9],
    [4.12, 2.9],
    [4.12, 3.5], // through bedroom doorway, in front of the wardrobe
    [4.12, 2.9],
    [1.88, 2.9],
    [1.88, 6.28], // around the island
    [-1.88, 6.28],
    [-1.88, 2.9], // return past the couch
    [0.76, 2.9],
    [0.76, 2.02],
  ])
})

test('the bedroom door connects to the standing desk, window and both bedsides', () => {
  const left = bed.x - bedside.offset, right = bed.x + bedside.offset
  followRoute([
    [0.76, 2.9],
    [bedroomDesk.x, 2.9],
    [bedroomDesk.x, 1.55],
    [5.94, 1.55],
    [5.94, 0.26], // window beside the desk
    [left, 2.96],
    [left, 1.35],
    [right, 1.35], // between the bench and the footboard
    [right, 2.96],
    [right, 1.35],
    [left, 1.35],
    [left, 2.9],
    [0.76, 2.9],
  ])
})

test('the bedroom desktop spans the standing desk footprint at standing height', () => {
  const { x, z, w, d } = bedroomDesk
  const furniture = apartment.getObjectByName('Bedroom')
  const down = new THREE.Raycaster()
  down.ray.direction.set(0, -1, 0)
  for (const side of [-1, 1]) {
    down.ray.origin.set(x + side * (w / 2 - 0.06), 1.62, z + d / 2 - 0.06)
    const [top] = down.intersectObject(furniture)
    assert.ok(top && Math.abs(top.point.y - 1.1) < 0.001)
  }
})

test('the desk chair offers a seat up close and from the aisle when facing it', () => {
  const { x, z } = deskChair
  for (const [dx, dz] of [[0.6,0], [-0.6,0], [0,0.6], [0,-0.6]]) {
    assert.equal(nearbyRest({ x:x+dx, z:z+dz, yaw:Math.PI }), deskPrompt)
  }
  assert.equal(nearbyRest({ x, z:z+1.25, yaw:0 }), deskPrompt)
  assert.equal(nearbyRest({ x, z:z+1.25, yaw:Math.PI }), null)
  assert.equal(nearbyRest({ x, z:z+1.5, yaw:0 }), null)
  for (const yaw of [1.63,2.12]) assert.equal(nearbyRest({ ...spawn(), yaw }), null)
  assert.equal(nearbyRest({ ...spawn(), yaw:0.92 }), deskPrompt)
})

test('the couch action only appears near the cushions and facing the seat', () => {
  const player = { ...spawn(), yaw: Math.PI / 2 }
  assert.equal(atCouch(player), false)
  walk(player, -3, 0, 60)
  assert.equal(atCouch(player), true)
  assert.equal(atCouch({ ...player, yaw: 0 }), false)
  assert.equal(atCouch({ ...player, yaw: -Math.PI / 2 }), false)
  assert.equal(atCouch({ ...player, z: 1.1 }), false)
  assert.equal(atCouch({ ...player, z: 3.75 }), false)
})

test('rest prompts follow the furniture in front of the player, including both sides of the bed', () => {
  for (const [spot, x, z, yaw] of [
    [restSpots.couch, -1.8, 2.3, Math.PI / 2],
    [restSpots.stool, 0.81, 3.82, Math.PI],
    [restSpots.toilet, 5.94, layout.toiletZ - 0.91, -Math.PI / 2], // approaching from the vanity
    [restSpots.toilet, 5.92, layout.toiletZ, -Math.PI / 2],
    [restSpots.bed, bed.x - bedside.offset, 2.96, -Math.PI / 2],
    [restSpots.bed, bed.x, 1.35, Math.PI],
    [restSpots.bed, bed.x + bedside.offset, 2.96, Math.PI / 2],
  ]) {
    assert.equal(nearbyRest({ x, z, yaw }), spot, spot.id)
    assert.equal(nearbyRest({ x, z, yaw: yaw + Math.PI }), null, spot.id)
  }
})

test('rest prompts exclude occupied seats, distant furniture and other rooms', () => {
  for (const [x, z, yaw] of [
    [-0.806, 3.8, Math.PI], // occupied stool
    [0.81, 2.65, Math.PI], // too far from the free stool
    [0.81, 6.05, 0], // behind the island
    [3.18, 1.88, -Math.PI / 2], // bedroom partition
    [3.65, 2.92, -Math.PI / 2], // still in the pocket door's path
    [bedroomDesk.x, 1.55, -Math.PI / 2], // at the standing desk
    [bed.x - bedside.offset, 4.61, 0], // opposite side of the bedroom wall
    [4.25, 6.87, -Math.PI / 2], // foyer beside the bathroom
  ]) assert.equal(nearbyRest({ x, z, yaw }), null, `at (${x}, ${z})`)
})

test('the parked bedroom panel always leaves the aisle clear in both directions', () => {
  for (const z of [2.62, 2.9, 3.31]) {
    const player = { x: 2.88, z }
    for (let i = 0; i < 5; i++) {
      walk(player, 1.25, 0, 8)
      at(player, 4.13, z, 'enter')
      walk(player, -1.25, 0, 8)
      at(player, 2.88, z, 'leave')
    }
  }
})

test('walk through the foyer to the bath and back to the chair', () => {
  followRoute([
    [1.88, 2.02],
    [1.88, 5.47], // skirt the island
    [4, 5.47],
    [4, layout.exitWall - 0.4], // apartment entrance
    [4, 5.99],
    [5.92, 5.99], // enter through the pocket door
    [5.92, layout.toiletZ], // approach the toilet
    [5.92, layout.bathBack - radius - 0.02], // pass both trays
    [5.92, 5.99],
    [1.88, 5.99],
    [1.88, 2.02],
    [0.76, 2.02],
  ])
})

test('the bath entrance is clear in both directions along either jamb', () => {
  for (const z of [5.7, 5.99, 6.19]) {
    const player = { x: 4, z }
    walk(player, 1.7, 0, 30)
    at(player, 5.7, z, 'enter bathroom')
    walk(player, -1.7, 0, 30)
    at(player, 4, z, 'leave bathroom')
  }
})

test('the paired trays leave 96 cm across the narrowest part of the toilet aisle', () => {
  // Measure between the actual collision faces where both fixtures overlap.
  const player = { x: 6.05, z: restSpots.toilet.view.z }
  walk(player, -1, 0, 20)
  const trayEdge = player.x - radius
  walk(player, 1, 0, 20)
  const toiletEdge = player.x + radius
  assert.ok(Math.abs(toiletEdge - trayEdge - 0.96) < 1e-5)
  assert.equal(nearbyRest({ ...player, yaw: -Math.PI / 2 }), restSpots.toilet)
})

test('the pedal bin and both cleaning tools stay beside the tank and out of the aisle', () => {
  const bath = apartment.getObjectByName('Bathroom')
  const down = new THREE.Raycaster()
  down.ray.direction.set(0, -1, 0)
  function fixture(x, z, low, high) {
    down.ray.origin.set(x, 0.8, z)
    const [hit] = down.intersectObject(bath)
    assert.ok(hit && hit.point.y >= low && hit.point.y <= high, `fixture at (${x}, ${z})`)
    const footprint = obstacles.find(o => Math.abs(o.x - x) < o.w / 2 && Math.abs(o.z - z) < o.d / 2)
    assert.ok(footprint && footprint.x - footprint.w / 2 > 6.58)
    return footprint
  }
  const bin = fixture(7.15, layout.toiletZ - 1.04, 0.3, 0.36)
  const brush = fixture(7.217, layout.toiletZ + 0.422, 0.56, 0.65)
  const plunger = fixture(7.118, layout.toiletZ + 0.521, 0.56, 0.65)
  assert.equal(brush, plunger, 'one shared holder')
  assert.ok(bin.z - bin.d / 2 > 6.5 && bin.z + bin.d / 2 < layout.toiletZ - 0.24)
  assert.ok(brush.z - brush.d / 2 > layout.toiletZ + 0.24 && brush.z + brush.d / 2 < layout.bathBack)
})

test('the towel bar and towel face the room from the back wall, clear of the litter trays', () => {
  const bath = apartment.getObjectByName('Bathroom')
  const positions = bath.geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) > 0.35 && positions.getZ(i) > 6.59) {
      assert.ok(positions.getX(i) > 5.62, 'keep the old rail wall and the space above both trays clear')
    }
  }
  // Check both exposed sides of the bar and the fabric below it from the aisle.
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0, 0.29)
  for (const [x, y] of [[6.02, 1.36], [6.62, 1.36], [6.32, 1]]) {
    ray.ray.origin.set(x, y, layout.bathBack - 0.3)
    assert.ok(ray.intersectObject(bath).length > 0, `back wall fixture at (${x}, ${y})`)
  }
})

test('the exhaust grille is flush with the ceiling over the toilet', () => {
  const bath = apartment.getObjectByName('Bathroom')
  const up = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
  for (const x of [6.67, 6.81, 6.95]) {
    up.ray.origin.set(x, 1.62, layout.toiletZ)
    const [cover] = up.intersectObject(bath)
    assert.ok(cover && cover.point.y > 2.82 && cover.point.y < 2.85)
  }
})

test('the vanity is accessible from the tub to the toilet', () => {
  followRoute([
    [1.88, 2.02],
    [1.88, 5.99],
    [5.85, 5.99],
    [5.85, 5.17 + radius], // walk up to the glass slider
    [5.85, 6.505], // pass the full width of the vanity
    [5.85, 5.87],
    [6.73 - radius, 5.87], // stand at the basin
  ])
})

test('the vanity meets the plumbing return and leaves the tub and glass completely clear', () => {
  const scene = new THREE.Scene()
  const room = createInterior(scene)
  const tub = room.find(o => o.z === 4.76 && o.d === 0.82)
  const vanity = room.find(o => o.z === 5.835 && o.d === 1.33)
  const end = tub.x + tub.w / 2
  assert.ok(Math.abs((tub.z + tub.d / 2) - (vanity.z - vanity.d / 2)) < 1e-6)
  assert.ok(vanity.x - vanity.w / 2 > end)
  const panel = scene.getObjectByName('Tub slider')
  for (const position of [0, panel.position.x, tubTravel]) {
    panel.position.x = position
    const span = new THREE.Box3().setFromObject(panel)
    assert.ok(span.min.x >= tub.x - tub.w / 2 && span.max.x < end)
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.28, 6), new THREE.Vector3(0, 0, -1))
  for (let x = tub.x - tub.w / 2 + 0.04; x < end - 0.03; x += 0.04) {
    ray.ray.origin.x = x
    const hit = ray.intersectObject(scene.getObjectByName('Bathroom'))[0]
    assert.ok(Math.abs(hit.point.z - 5.17) < 0.01, 'unobstructed tub apron')
  }
})

test('the foyer keeps two metres clear where the two closets overlap', () => {
  const z = (layout.closetZ - 0.9 + layout.laundryZ + layout.laundryWidth / 2) / 2
  const player = { x: layout.exitX, z, yaw: Math.PI, pitch: -0.13 }
  walk(player, -2, 0, 30)
  const left = player.x - radius
  assert.ok(!atFrontDoor(player))
  walk(player, 2, 0, 30)
  assert.ok(!atFrontDoor(player))
  assert.ok(player.x + radius - left >= 2)
})

test('the shoe closet remains in reach outside the door sweep', () => {
  const { landingLeft, closetZ: z } = layout
  const player = { x: layout.exitX, z, yaw: Math.PI / 2 }
  movePlayer(player, -3, 0, obstacles)
  at(player, landingLeft + 0.25 + radius, z, 'shoe closet')
  const tap = new THREE.Ray(new THREE.Vector3(player.x, 1.62, z), new THREE.Vector3(-1, 0, 0))
  assert.ok(facingCloset(player) && facingCloset(player, tap))
})

test('the feeding station fits beside the shoe closet and leaves a clear path to the exit', () => {
  const station = apartment.getObjectByName('Cat feeding station')
  const bounds = new THREE.Box3().setFromObject(station)
  assert.ok(!bounds.isEmpty())
  assert.ok(bounds.min.x >= 2.33 && bounds.max.x <= 2.98)
  assert.ok(bounds.min.z >= 7.88 && bounds.max.z <= 9.09)
  assert.ok(bounds.min.y >= -1e-5 && bounds.max.y <= 0.48)
  const player = { x: layout.exitX, z: 8.48 }
  movePlayer(player, -2, 0, obstacles)
  at(player, 2.61 + 0.51 / 2 + radius, 8.48, 'feeding station')
  movePlayer(player, layout.exitX - player.x, 0, obstacles)
  movePlayer(player, 0, 3, obstacles)
  at(player, layout.exitX, layout.exitWall - radius, 'front door')
})

test('the exposed foyer floor runs from the kitchen to the closets', () => {
  const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  apartment.updateMatrixWorld()
  for (const z of [layout.kitchenBack + 0.8, layout.closetZ]) {
    down.ray.origin.set(layout.exitX, 0.4, z)
    const surface = down.intersectObject(apartment).find(hit => !hit.object.material.transparent)
    assert.equal(surface.object.name, 'Walnut floor')
  }
})

test('the refrigerator is accessible all the way to the left wall', () => {
  followRoute([
    [0.76, 2.9],
    [-1.88, 2.9],
    [-1.88, 5.96],
    [-3.18, 5.96],
    [-3.18, 6.5],
  ])
})

test('the exit is confined to the front-door area and clears on departure', () => {
  const player = { x: 4, z: 5.47, yaw: Math.PI, pitch: -0.13 }
  assert.equal(atFrontDoor(player), false)
  walk(player, 0, 0.85, 25)
  assert.equal(atFrontDoor(player), false) // still beside the bathroom doorway
  walk(player, 0, layout.exitWall - 0.76 - player.z, 110)
  assert.equal(atFrontDoor(player), true)
  walk(player, 0, 2, 50)
  assert.equal(atFrontDoor(player), true)
  walk(player, 0, -1.93, 50)
  assert.equal(atFrontDoor(player), false)
  assert.equal(atFrontDoor({ ...player, x: 4.95, z: 6.85 }), false) // bathroom wall
  assert.equal(atFrontDoor({ ...player, x: 3.1, z: 6.75 }), false) // kitchen
})

test('looking at the bathroom, the floor, or off the exit panel never offers the B1 garage', () => {
  const eye = { x: layout.exitX, z: layout.exitWall - 0.95, yaw: Math.PI, pitch: -0.25 }
  for (const yaw of [Math.PI, -Math.PI, 3 * Math.PI, Math.PI - 0.26]) {
    assert.ok(atFrontDoor({ ...eye, yaw }))
  }
  for (const yaw of [0, -Math.PI / 2, Math.PI / 2, Math.PI * 0.75]) {
    assert.ok(!atFrontDoor({ ...eye, yaw }))
  }
  assert.ok(!atFrontDoor({ ...eye, pitch: -1.18 }))
  assert.ok(!atFrontDoor({ ...eye, pitch: 0.73 }))
  assert.ok(!atFrontDoor({ ...eye, x: layout.exitX + 0.47, yaw: Math.PI + 0.35 }))
  for (let z = 5.45; z <= 6.54; z += 0.02) {
    assert.ok(!atFrontDoor({ ...eye, z }))
    assert.ok(!atFrontDoor({ ...eye, z, yaw: -Math.PI / 2 }))
  }
})

// Hit each face head-on. A one-frame displacement exceeds the full apartment
// length, so merely testing the destination would tunnel through the walls.
const trayDepth = 0.57
const nearTray = layout.bathBack - 1.5 * trayDepth, cornerTray = layout.bathBack - 0.5 * trayDepth
const hits = [
  ['Hudson window', 1.88, 2.02, 0, -10, 1.88, radius],
  ['kitchen side wall', -1.88, 5.96, -10, 0, -3.4 + radius, 5.96],
  ['refrigerator', -3.18, 5.96, 0, 10, -3.18, 6.762 - radius],
  ['bedroom partition', 0.76, 4.03, 10, 0, 3.4 - radius, 4.03],
  ['bedroom exterior wall', 5.94, 1.35, 10, 0, bedroom.right - radius, 1.35],
  ['wardrobe', 4.17, 2.9, 0, 10, 4.17, 3.75 - radius],
  ['bedroom desk', bedroomDesk.x, 2.9, 0, -10, bedroomDesk.x, bedroomDesk.z + bedroomDesk.d / 2 + radius],
  ['window bench', bed.x, 1.35, 0, -10, bed.x, 0.7 + radius],
  ['bedroom plant', 8.93, 1.35, 0, -10, 8.93, 0.93 + radius],
  ['footboard', bed.x, 1.35, 0, 10, bed.x, bed.z - bed.d / 2 - radius],
  ['desk', 0.76, 2.02, 0, -10, 0.76, 1.02 + radius],
  ['hammock mount', 1.88, 0.48, -10, 0, 1.30 + radius, 0.48],
  ['cat pole', 1.88, 1.21, 10, 0, 2.55 - radius, 1.21],
  ['window hammock', 1.88, 0.33, 10, 0, 2.26 - radius, 0.33],
  ['chair', 0, 2.02, 0, -10, 0, deskChair.z + deskChair.d / 2 + radius],
  ['couch', 0.76, 2.3, -10, 0, -2.44 + radius, 2.3],
  ['bed', 0.76, 2.9, 10, 0, bed.x - bed.w / 2 - radius, 2.9],
  ['island', 0, 2.9, 0, 10, 0, 4.738 - radius],
  ['occupied stool', -0.806, 2.9, 0, 10, -0.806, 4.102 - radius],
  ['counter', 0, 6.28, 0, 10, 0, 6.934 - radius],
  ['foyer entrance wall', 4, 5.47, 0, 10, 4, layout.exitWall - radius],
  ['laundry swing', 4, layout.laundryZ, 10, 0, layout.landingRight - layout.laundrySweep - radius, layout.laundryZ],
  ['walkway past laundry', 4, layout.exitWall - 0.5, 10, 0, layout.landingRight - radius, layout.exitWall - 0.5],
  ['bathroom partition', 4, 6.87, 10, 0, 4.9 - radius, 6.87],
  ['pocket door edge', 4.96, 5.99, 0, 10, 4.96, 6.4075 - radius],
  ['near litter tray', 6.1, nearTray, -10, 0, 5.62 + radius, nearTray],
  ['corner litter tray', 6.1, cornerTray, -10, 0, 5.62 + radius, cornerTray],
  ['trays from doorway', 5.32, 5.99, 0, 10, 5.32, layout.bathBack - 2 * trayDepth - radius],
  ['bathroom back wall', 5.92, 5.99, 0, 10, 5.92, layout.bathBack - radius],
  ['foyer to bedroom', 4, 5.47, 0, -10, 4, 4.35 + radius],
  ['vanity', 4, 5.99, 10, 0, 6.73 - radius, 5.99],
  ['toilet', 5.92, layout.toiletZ, 10, 0, 6.58 - radius, layout.toiletZ],
  ['bathtub', 5.52, 5.99, 0, -10, 5.52, 5.17 + radius],
]
for (const [name, steps] of [
  ['swept', 1],
  ['incremental', 400],
]) {
  test(`${name} movement stops one player radius before walls and furniture`, () => {
    for (const [label, x, z, dx, dz, endX, endZ] of hits) {
      const player = { x, z }
      walk(player, dx, dz, steps)
      at(player, endX, endZ, label)
    }
  })
}

test('diagonal motion slides along a wall, then releases when walking away', () => {
  const player = { x: 3.02, z: 3.91 }
  walk(player, 0.8, 0.57, 30)
  at(player, 3.4 - radius, 4.48, 'wall slide')
  walk(player, -0.52, 0, 20)
  at(player, 2.68, 4.48, 'leaving the wall')
})

test('diagonal motion preserves sideways travel along the desk edge', () => {
  const player = spawn()
  walk(player, 0.2, -1.9, 60)
  at(player, 0.96, 1.02 + radius, 'desk slide')
})
