import * as THREE from 'three'

// Component dimensions are in millimetres. Everything is baked by the desk
// builder into the existing case and LED meshes, including the colour ramps.
const black = 0x101117, carbon = 0x1a1c24, graphite = 0x30343e
const steel = 0x595e6c, nickel = 0x969ba8, shadow = 0x080910
const spectrum = [0x73ebff, 0x8180ff, 0xee62ff, 0xff7186, 0xffda73, 0x69ffbd, 0x73ebff]
  .map(hex => new THREE.Color(hex))

function rainbow(mesh, phase) {
  const { position, color } = mesh.geometry.attributes
  const tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.euclideanModulo(phase(position.getX(i), position.getY(i)), 1) * 6
    const j = Math.floor(t)
    tint.lerpColors(spectrum[j], spectrum[j + 1], t - j)
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
}

function board({ box, disc, wire, put }) {
  box(-77, 243, -64, 244, 305, 3, 0x20232a)
  for (const x of [-192, -54, 38]) {
    for (const y of [98, 232, 389]) disc(x, y, -62, 3, 2, steel, 6)
  }
  // Heat spreaders over the rear I/O, upper power stages and both M.2 slots.
  box(-170, 323, -42, 52, 123, 38, carbon)
  box(-163, 326, -22, 40, 110, 5, graphite)
  for (let i = 0; i < 9; i++) box(-163, 296 + i * 7, -18, 33, 2.5, 4, black).rotation.z = 0.44
  box(-92, 379, -49, 112, 27, 26, carbon)
  for (let i = 0; i < 13; i++) box(-140 + i * 8, 379, -34, 4, 26, 7, graphite)
  for (const y of [119, 247]) {
    box(-110, y, -56, 149, 25, 13, graphite)
    for (const dy of [-7, 0, 7]) box(-111, y + dy, -49, 119, 2, 2, black)
    for (const x of [-179, -41]) disc(x, y, -49, 2.3, 1.5, nickel, 8)
  }
  for (let i = 0; i < 7; i++) {
    box(-136, 280 + i * 12, -57, 8, 10, 11, steel)
    disc(-120 + i * 11, 360, -57, 3.7, 10, steel, 10)
  }
  disc(-9, 120, -58, 13, 9, black)
  disc(-9, 120, -53, 10, 2, nickel)
  box(25, 115, -52, 29, 34, 20, carbon)
  for (const y of [106, 115, 124]) box(25, y, -41, 21, 4, 2, shadow)

  // Four sockets, alternately populated. Each diffuser carries a continuous
  // colour gradient from one retention clip to the other.
  for (const x of [-19, -8, 3, 14]) {
    box(x, 315, -56, 8, 138, 13, black)
    for (const y of [246, 384]) box(x, y, -52, 8, 10, 21, steel)
    if (x === -19 || x === 3) continue
    box(x, 315, -34, 9, 133, 45, graphite)
    for (let j = 0; j < 7; j++) box(x, 268 + j * 16, -14, 10, 7, 8, black)
    const bar = put(new THREE.BoxGeometry(7, 127, 7, 1, 16, 1), 0xffffff, x, 315, -8, true)
    rainbow(bar, (_, y) => y / 152 + (x < 0 ? 0.43 : 0.56))
  }
  box(37, 307, -50, 14, 58, 25, black)
  for (let i = 0; i < 10; i++) {
    const y = 284 + i * 5
    wire(i % 3 ? carbon : graphite, 2.3, [37, y, -39], [39, y, -16],
      [53, y, -10], [62, y, -27], [59, y, -74])
  }
  box(51, 307, -10, 5, 53, 7, black)
  box(59, 307, -66, 19, 62, 4, shadow)
}

function cooler({ box, disc, put }) {
  const px = -88, py = 320
  for (const dx of [-38, 38]) {
    box(px + dx, py, -53, 11, 84, 8, steel)
    for (const dy of [-37, 37]) {
      disc(px + dx, py + dy, -43, 4.3, 18, graphite)
      disc(px + dx, py + dy, -33, 3, 3, nickel, 6)
    }
  }
  box(px, py, -48, 72, 72, 29, black, 5)
  box(px, py, -19, 68, 68, 41, graphite, 8)
  box(px, py, 2, 67, 67, 6, black, 3)

  const rim = new THREE.Shape()
  rim.moveTo(-22, -31)
  rim.lineTo(22, -31).quadraticCurveTo(31, -31, 31, -22)
  rim.lineTo(31, 22).quadraticCurveTo(31, 31, 22, 31)
  rim.lineTo(-22, 31).quadraticCurveTo(-31, 31, -31, 22)
  rim.lineTo(-31, -22).quadraticCurveTo(-31, -31, -22, -31)
  const ring = put(new THREE.ShapeGeometry(rim, 6), 0xffffff, px, py, 5.2, true)
  rainbow(ring, (x, y) => Math.atan2(y, x) / (Math.PI * 2) + 0.38)
  const lid = new THREE.ShapeGeometry(rim, 6).scale(0.925, 0.925, 1)
  put(lid, 0x0c0e14, px, py, 5.5)
  const bolt = new THREE.Shape()
  bolt.moveTo(0, 14)
  bolt.lineTo(10, 14).lineTo(1, 3).lineTo(9, 3)
  bolt.lineTo(-7, -14).lineTo(-2, -2).lineTo(-10, -2)
  put(new THREE.ShapeGeometry(bolt), 0xf4faff, px, py, 5.9, true)

  // Two separate loops clear the card, the memory heat spreaders and the
  // top fans. The last bend turns back into the end tank behind the glass.
  for (const side of [-1, 1]) {
    const x = px + side * 11
    const end = 164 - side * 11
    box(x, 284, -11, 16, 14, 18, black, 3)
    for (const y of [278, 273]) box(x, y, -11, 15, 3, 15, steel, 1)
    disc(end, 440, 114, 8.4, 14, carbon)
    disc(end, 440, 121, 8.6, 3, steel)
    const path = new THREE.CatmullRomCurve3([
      [x, 280, -11], [x, 266, -9], [-72 + side * 13, 249 + side * 8, 28],
      [-13 + side * 9, 241 + side * 10, 72], [51 + side * 5, 262 + side * 13, 100],
      [112 - side * 7, 311 + side * 8, 119], [end - 8, 376, 129],
      [end, 421, 129], [end, 436, 127], [end, 440, 120],
    ].map(point => new THREE.Vector3(...point)))
    const tube = put(new THREE.TubeGeometry(path, 72, 6.3, 8), carbon, 0, 0, 0)
    const { color, uv } = tube.geometry.attributes
    for (let i = 0; i < color.count; i++) {
      const k = 0.72 + 0.38 * Math.cos(2 * Math.PI * (uv.getX(i) * 31 + uv.getY(i) * 3))
      color.setXYZ(i, k * 0.025, k * 0.029, k * 0.043)
    }
  }
}

// The SFX-L case is 130 × 125 × 63.5 mm. Its fan draws from the perforated
// floor on 4 mm isolators, leaving 15 mm below the card's intake.
function powerSupply({ box, disc, put, wire }) {
  for (const x of [-202,-93]) box(x,62,55,12,4,106,shadow)
  box(-148,95.75,55,130,63.5,125,graphite,2.6)
  box(-148,95.75,117.9,123,55,.8,black)
  for (const x of [-206,-90]) {
    for (const y of [72,119]) disc(x,y,118.9,2.1,1.2,steel,6)
  }
  for (let i=0;i<5;i++) {
    box(-195+i*4.8,96,118.9,2.6,25,1.2,i===4 ? 0xebb96f : steel).rotation.z = -.34
  }
  // Stencil on the side panel. Reuse the case draw and its lighting, with
  // no new texture, alpha pass or animated light for the wattage badge.
  const segments = [
    [0,9,10,2.6],[5,4.5,2.6,8.4],[5,-4.5,2.6,8.4],[0,-9,10,2.6],
    [-5,-4.5,2.6,8.4],[-5,4.5,2.6,8.4],[0,0,10,2.6],
  ]
  for (const [index,mask] of [0x7f,0x6d,0x3f].entries()) {
    segments.forEach(([x,y,w,h],i) => {
      if (mask & (1<<i)) box(-160+index*16+x,97+y,118.7,w,h,.8,0xd4dae1)
    })
  }
  const w = new THREE.Shape()
  w.moveTo(-8,6).lineTo(-5,6).lineTo(-3.6,-2).lineTo(-1,6)
    .lineTo(1,6).lineTo(3.6,-2).lineTo(5,6).lineTo(8,6)
    .lineTo(5,-6).lineTo(2,-6).lineTo(0,1).lineTo(-2,-6).lineTo(-5,-6)
  put(new THREE.ShapeGeometry(w),0xf0c788,-110,93,118.75)
  box(-134,81,118.7,69,1.4,.8,steel)
  // The two sleeved board harnesses disappear through a rubber-lined
  // opening into the space behind the motherboard tray.
  box(58,93,-70,32,46,2,shadow)
  for (const y of [83,103]) {
    box(-81,y,11,4,17,34,black)
    box(-74,y,11,10,13,31,steel)
    wire(carbon,6,[-70,y,11],[-28,y,11],[24,y,9],[55,y,-7],[58,y,-70])
    for (const x of [-38,12]) box(x,y,11,6,14,15,graphite)
  }
  box(-81,94,72,4,18,37,black)
  box(-74,94,72,10,14,34,steel)
}

function graphicsCard({ box, cylinder, wire }) {
  // Expansion slot, metal bracket and the short connections to the two
  // display ports on the rear of the chassis.
  box(-96, 204, -51, 157, 12, 23, black)
  box(-210, 179, 17, 4, 68, 151, steel)
  for (const z of [-52, -21]) box(-202, 200, z, 20, 12, 19, graphite)
  box(-54, 176, 26, 310, 53, 127, black)
  box(-54, 204, 26, 311, 4, 132, carbon)
  box(-54, 210, 26, 312, 8, 132, graphite, 3)
  box(-111, 214, 26, 171, 1, 115, carbon)
  for (const x of [-190, -30, 90]) {
    for (const z of [-28, 80]) cylinder(x, 214.5, z, 2.4, 1.5, steel, 8)
  }
  for (const side of [-1, 1]) {
    box(-106, 215, 24, 9, 2, 75, black).rotation.y = side * 0.78
    for (const z of [-25, 25]) cylinder(-106 + side * 25, 216, 24 + z, 3.2, 1.4, steel, 8)
  }
  for (let i = 0; i < 10; i++) {
    box(8 + i * 7.2, 214, 26, 4, 1, 87, shadow).rotation.y = -0.27
  }

  // Recessed fin banks behind a stepped, black side rail. Leave the ends
  // exposed so the heatsink reads through both panes of the case.
  for (let i = 0; i < 66; i++) {
    const x = -197 + i * 4.4
    if (x > -51 && x < -12) continue
    box(x, 185, 89, 1.55, 34, 4, i % 3 ? steel : 0x424957)
  }
  box(-54, 156, 90, 308, 17, 9, carbon, 2)
  box(-54, 202, 92, 308, 5, 5, black)
  box(-108, 183, 93, 104, 35, 5, black)
  box(39, 176, 93, 82, 22, 5, black)
  for (const x of [-164, -52, 1, 85]) {
    box(x, 179, 93, 10, 44, 5, carbon).rotation.z = -0.36
  }
  for (let i = 0; i < 5; i++) box(-142 + i * 6, 183, 96, 2, 19, 1, graphite).rotation.z = -0.36
  box(-88, 174, 96, 47, 1.5, 1, steel)
  box(65, 158, 95, 29, 1.5, 1, 0x91e6ff, 0, true)
  for (let i = 0; i < 12; i++) box(101, 184, -26 + 9.3 * i, 5, 32, 4, graphite)
  for (const y of [163, 204]) box(102, y, 26, 6, 8, 131, carbon)
  box(-54, 149, 26, 308, 8, 130, carbon, 3)
  for (const x of [-153, -54, 45]) {
    cylinder(x, 145, 26, 46, 2, shadow, 24)
    cylinder(x, 144, 26, 15, 3, graphite, 16)
    for (let i = 0; i < 9; i++) {
      const a = i * 2 * Math.PI / 9
      box(x + 29 * Math.cos(a), 144, 26 + 29 * Math.sin(a), 30, 2, 9, carbon).rotation.y = -a + 0.47
    }
  }

  // Turn the individually sleeved leads through a quarter twist between
  // the card's top latch and the modular socket on the end of the PSU.
  box(-31, 194, 96, 36, 17, 16, black)
  box(-31, 204, 99, 17, 3, 13, graphite)
  for (let i = 0; i < 8; i++) {
    const x = -45 + i * 4
    const z = 58 + i*4
    wire(i % 3 ? carbon : graphite, 1.75, [x,194,102], [x,194,115],
      [x,182,128], [x+3,154,129], [x+9,115,120],
      [x+10,98,88+i*3], [-50,94,z], [-70,94,z])
  }
  box(-28, 154, 129, 35, 5, 6, black)
  box(-22,115,120,35,5,6,black).rotation.x = 0.49
  box(-61,94,72,5,6,34,black)
}

export function addHardware(b, pc) {
  const parts = b.group(0, 0, 0, 0, pc)
  parts.scale.setScalar(0.001)
  const cylinder = (x, y, z, radius, height, color, sides = 16) =>
    b.cyl(parts, x, y, z, radius, radius, height, color, sides)
  const draw = {
    cylinder,
    disc(...args) { cylinder(...args).rotation.x = Math.PI / 2 },
    box: (...args) => b.box(parts, ...args),
    wire: (...args) => b.pipe(parts, ...args),
    put: (...args) => b.put(parts, ...args),
  }
  board(draw)
  cooler(draw)
  powerSupply(draw)
  graphicsCard(draw)
}
