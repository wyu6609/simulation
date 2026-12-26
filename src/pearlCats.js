// Adapted from Pearl Garage, src/model/tripCats.js at afc98a1.
// Keep the hatch-facing profiles in their original mm and +X coordinates.
// Bind each surface to the apartment's moving joints in cm, facing +Z.
import * as T from 'three'

// Measurements in mm, facing the hatch (+X). Each coat has its own pattern,
// including the length of the blaze between the eyes and the front socks.
const coats = [
  { fur: 0x57545a, bib: 0xfffaf0, blaze: 34, eyes: 0xbebd8f, stripes: 0, socks: 144, tilt: -0.034 },
  {
    fur: 0x958980,
    bib: 0xfff7e8,
    blaze: 20,
    eyes: 0xb6c38a,
    stripes: 0.82,
    socks: 123,
    tilt: -0.207,
  },
  {
    fur: 0x746e68,
    bib: 0xe0d4bf,
    blaze: 0,
    eyes: 0xbbc495,
    stripes: 0.94,
    socks: 223,
    tilt: -0.065,
  },
  {
    fur: 0x908883,
    bib: 0xfffcf5,
    blaze: 24,
    eyes: 0xcbbc91,
    stripes: 0.84,
    socks: 168,
    tilt: 0.035,
  },
]
const { sin, cos, PI, abs, sqrt, exp } = Math
const { smoothstep: smooth } = T.MathUtils
const tau = 2 * PI
const gaussian = (v) => exp(-v * v)
const rgb = (hex) => new T.Color(hex)


// Top row then bottom row as viewed through the open liftgate.
// Apartment array order is driven by home/perch behavior, not bed position.
export const hatchOrder = ['Ninja', 'Shadow', 'Loki', 'Snowball']
export function pearlCoat(name) {
  const index = hatchOrder.indexOf(name)
  if (index < 0) throw Error('Unknown cat '+name)
  return { ...coats[index], index, name, size:[1,.964,.942,.992][index],
    ear:[.072,.045,.155,.356][index] }
}

// Radial iris fibers, the dark limbus, a pair of window reflections, and
// a different pupil dilation for each of the four cats.
const irisSize = 128
export function irisPixels() {
  const n = irisSize
  // Sample shared fibres and window reflections just once. Only the
  // tint and pupil aperture differ between the four original portraits.
  const pixels = coats.map(() => new Uint8Array(n*n*4))
  const tint = coats.map(coat => rgb(coat.eyes))
  const pupils = [4.12, 4.83, 5.84, 4.27]
  const narrowest = Math.min(...pupils)
  const dark = rgb(0x151413),
    glint = rgb(0xffffff)
  const tone = new T.Color()
  function write(data, k) {
    data[k] = Math.min(255, 255 * tone.r)
    data[k + 1] = Math.min(255, 255 * tone.g)
    data[k + 2] = Math.min(255, 255 * tone.b)
    data[k + 3] = 255
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = 30 * (i / n - 0.5),
        y = 30 * (j / n - 0.5)
      const r = sqrt(x*x + y*y)
      // The same high window is reflected in both corneas. A soft upper
      // reflection sits behind the two much smaller, sharper catchlights.
      const shine =
        0.93 * gaussian((x - 3.05) / 0.88) * gaussian((y - 3.7) / 1.04) +
        0.48 * gaussian((x - 0.86) / 0.58) * gaussian((y - 3.41) / 0.88) +
        0.064 * gaussian((x - 2.2) / 6) * gaussian((y - 4.22) / 2.7) +
        0.12 * gaussian((x + 4.8) / 0.99) * gaussian((y + 3.3) / 0.84)
      const k = 4 * (j * n + i)
      // Outside the limbus or inside the narrowest pupil all four eyes
      // have the same dark base and glint. Shade and encode it just once.
      const vertical = (y / 8.85) ** 2
      if (r >= 10.72 || (x / narrowest) ** 2 + vertical <= .937 ** 2) {
        tone.copy(dark).lerp(glint, Math.min(1,shine)).convertLinearToSRGB()
        for (const data of pixels) write(data, k)
        continue
      }
      const angle = Math.atan2(y, x)
      const fibers =
        0.93 +
        0.052 * cos(64 * angle + sin(r * 1.55)) +
        0.047 * cos(109 * angle + r) +
        0.04 * cos(23 * angle + 0.5 * r)
      const brightness = fibers * (1.23 - 0.52 * smooth(y, -4, 8))
      const rim = smooth(r, 7.82, 10.72)
      for(let c=0;c<coats.length;c++) {
        const opening = sqrt((x / pupils[c]) ** 2 + vertical)
        tone.copy(tint[c])
          .multiplyScalar(brightness * (0.73 + 0.27 * smooth(opening, 0.82, 1.44)))
          .lerp(dark, rim)
          .lerp(dark, 1 - smooth(opening, 0.937, 1))
          .lerp(glint, Math.min(1,shine))
          .convertLinearToSRGB()
        write(pixels[c], k)
      }
    }
  return pixels
}

export function irisTextures(pixels = irisPixels()) {
  return pixels.map(data => {
    const map = new T.DataTexture(data,irisSize,irisSize)
    map.colorSpace = T.SRGBColorSpace
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.generateMipmaps = map.needsUpdate = true
    return map
  })
}

// Bake all of the coat, pads and small details into one mesh per joint.
function batch(pivot = [0, 0, 0]) {
  const pos = [],
    tint = [],
    uv = [],
    idx = []
  const grids = []
  const solid = new T.Color()

  function sheet(n, m, point, paint, project) {
    const varying = typeof paint === 'function'
    if (!varying) solid.set(paint)
    grids.push({ start:idx.length, count:6*n*m, offset:pos.length/3, width:n, height:m, sheet:true })
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          v = j / m
        const [x, y, z] = point(u, v)
        const k = pos.length / 3
        const color = varying ? paint(x, y, z, u, v) : solid
        const { r, g, b } = color.isColor ? color : rgb(color)
        tint.push(r, g, b)
        pos.push(x - pivot[0], y - pivot[1], z - pivot[2])
        if (project) uv.push(...project(x, y, z))
        if (j < m && i < n) idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2)
      }
  }
  function oval([x, y, z], [a, b, c], paint, n = 16) {
    sheet(
      n,
      n / 2,
      (u, v) => {
        const h = (v - 0.5) * PI,
          t = tau * u
        return [x + a * cos(t) * cos(h), y + b * sin(h), z + c * sin(t) * cos(h)]
      },
      paint,
    )
  }
  const sample = new T.Vector3(), xyz = []
  function strand(points, radius, paint, steps = 12, sides = 6) {
    const line = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)))
    const frames = line.computeFrenetFrames(steps, false)
    const centers = line.getSpacedPoints(steps)
    sheet(
      sides,
      steps,
      (u, v) => {
        const i = Math.round(v * steps)
        const r = typeof radius === 'function' ? radius(v) : radius
        return sample.copy(centers[i])
          .addScaledVector(frames.normals[i], r * cos(tau * u))
          .addScaledVector(frames.binormals[i], r * sin(tau * u))
          .toArray(xyz)
      },
      paint,
    )
  }
  function finish(normals = true) {
    const geo = new T.BufferGeometry()
    geo.userData.grids = grids
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
    // Only the separately textured eyes use UVs. Fur grain is sampled
    // from the bone-local position in the coat shader.
    if (uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    if (normals) geo.computeVertexNormals()
    return geo
  }
  return { sheet, oval, strand, finish }
}

// A small scale adjustment leaves room for the longer legs and the hands
// underneath the cat. Keep the eye and ear pivots in exactly the same space.
const faceSize = .14
function fit(geometry, size) {
  return geometry.rotateY(-PI/2).scale(size,size,size)
}

export function fitPearl(rig, coat, torso, skull, ears, mouth) {
  const { index } = coat
  const slate = rgb(coat.fur).multiplyScalar(1.1),
    white = rgb(coat.bib).multiplyScalar(1.11),
    umber = rgb(0x403837)
  const plain = index === 2
  let state = index + 31
  const rand = () => (state = Math.imul(state, 16807) >>> 0) / 4294967296
  const chest = batch()
  const head = batch()
  // Each sample is copied into the batch before the next point is shaded.
  const sample = new T.Color()
  const cheekHighlight = rgb(plain ? 0xbaaa96 : 0xf1d6b5)
  function color(level = 1, bib = 0, dark = 0) {
    return sample.copy(slate)
      .lerp(umber, dark * coat.stripes)
      .lerp(white, bib)
      .multiplyScalar(level)
  }
  function brindle(x, y, z) {
    const line = cos(x * 0.155 + 2 * sin(y * 0.027) + z * 0.026)
    const stripe = smooth(line, -0.06, 0.98) * smooth(abs(z), 26, 66)
    // The carried pose reveals the pale underside hidden by the bed.
    const belly = (1-smooth(y,11,37)) * smooth(x,-128,-35) * (plain ? .18 : 1)
    return color(0.58 + 0.55 * smooth(y, 0, 140) + .32*belly, belly, stripe * 0.93)
  }
  function collar(x, y, z) {
    const width = [53, 44, 28, 52][index] - 0.39 * (129 - y) + 4 * sin(y * 0.13 + z * 0.1)
    const throat = (1-smooth(abs(z),width-11,width+8)) * smooth(x,78,104)
    const bib = Math.max(throat*(1-smooth(y,124,150)),(1-smooth(y,12,42))*(plain ? .18 : 1))
    return color(
      0.54 + .35*bib + 0.36 * smooth(y, 10, 100) - 0.38 * smooth(y, 83, 116) * gaussian(z / 53),
      bib,
      0.44 * smooth(cos(y * 0.35 + abs(z) * 0.069), 0.25, 1),
    )
  }
  // Run the long axis through the rows so the distant index can
  // preserve stripe spacing while decimating around the circumference.
  chest.sheet(24,36,(u,v)=>{
    const angle = (v-.5)*PI
    const r = cos(angle)
    return [-49 + 155*sin(angle), 78 + 75*sin(tau*u)*r, [80,72,70,75][index]*cos(tau*u)*r]
  },brindle)
  chest.oval([69, 86, 0], [76, 84, 67], collar, 40)
  // Keep the ruff wispy on its profile. Each tapered tuft is batched with
  // its root instead of drawing layers of transparent hair cards.
  for (let i = 0; i < 64; i++) {
    const t = (rand() - 0.5) * 3.1
    const v = 0.25 + 0.8 * rand()
    const x = 69 + 76 * cos(t) * cos(v),
      y = 86 + 84 * sin(v),
      z = 67 * sin(t) * cos(v)
    const sweep = sin(t) * (4 + rand() * 7)
    const fall = 4 + 9 * rand()
    chest.sheet(
      1,
      1,
      (u, q) => [x + q * 8 * cos(t), y - q * fall, z + q * sweep + (u - 0.5) * (1 - q) * 3],
      collar(x, y, z).multiplyScalar(0.81 + 0.35 * rand()),
    )
  }
  const ruff = chest.finish(false) // compute once after shaping the neck
  const p = ruff.attributes.position
  for (let i=ruff.userData.grids[1].offset;i<p.count;i++) {
    // Taper the back of the neck away from the skull as the head turns.
    const y = p.getY(i)
    if (y>90) p.setY(i,90+(y-90)*.73)
  }
  ruff.computeVertexNormals()
  fit(ruff.translate(17,-78,0),.116)
  ruff.userData.grids[0].keepRows = true
  rig.add(torso,null,ruff)
  rig.fringe(torso,coat.fur,ruff,'chest')

  // Fit the forehead, cheek, nasal bridge and both whisker pads to one
  // continuous surface. Eyes, lids, nose leather and whiskers all use
  // that same surface for their attachment points.
  const broad = [58, 54, 51, 56][index]
  const eyeGap = [21.2, 20.6, 20.1, 21.1][index]
  const height = [14.2, 16.9, 18.2, 19.1][index]
  const width = [10.5, 10.9, 10.3, 11.2][index]
  const cheek = [2.9, 1, 0, 2.1][index]
  const dome = (y) => sqrt(Math.max(0, 1 - ((y + 4) / 45) ** 2))
  // Broad temples taper down to the jaw. Slide the centre of successive
  // sections forward below the mouth so the chin sits under the nose.
  const skullWidth = (y) =>
    dome(y) ** 0.88 * (broad + cheek * gaussian((y + 12) / 12) - 19 * smooth(-y, 16, 46))
  const centerX = (y) => 30 * smooth(-y, 25, 49) - 8 * smooth(y, 21, 41)
  function profile(y, z) {
    const a = abs(z)
    const cross = Math.max(0, 1 - (z / Math.max(0.001, skullWidth(y))) ** 2)
    const depth = dome(y) * cross ** 0.43
    const brow = 3.1 * gaussian((y - 14 - 0.17 * (a - eyeGap)) / 8) * gaussian((a - eyeGap) / 19)
    const orbit = 3.3 * gaussian((a - eyeGap) / 10.9) * gaussian((y - 2) / 8)
    // A short stop between the eyes runs into a sloping nasal bridge.
    const bridge =
      (6.4 * gaussian((y + 5) / 15) + 22 * gaussian((y + 20) / 10.2)) * gaussian(z / 11.7)
    const pads = 23.7 * gaussian((a - 10.6) / 15.7) * gaussian((y + 26.3) / 10.5)
    const muzzle =
      Math.hypot(0.89 * bridge, 0.88 * pads) + 2.8 * gaussian(a / 21) * gaussian((y + 24) / 11)
    const chin = 12 * gaussian(z / 17.8) * gaussian((y + 39) / 6.9)
    return centerX(y) + 51 * depth + (brow - orbit + muzzle + chin) * smooth(depth, 0, 0.4)
  }
  function skullPoint(u, v) {
    const t = (u - 0.5) * tau
    const angle = t * (0.5 + 0.5 * (t / PI) ** 2)
    const y = -4 + 45 * sin((v - 0.5) * PI)
    const z = skullWidth(y) * sin(angle)
    return [cos(angle) >= 0 ? profile(y, z) : centerX(y) + 57 * cos(angle) * sin(v * PI), y, z]
  }
  function mask(x, y, z) {
    const a = abs(z)
    const front = smooth(x, 3, 28)
    const noise =
      0.91 * sin(1.5 * z - y) + 1.1 * sin(0.37 * y + 0.31 * x) + 0.56 * cos(0.8 * z + 0.49 * y)
    const fan = a + 2.9 * sin(0.19 * y) + 0.73 * noise
    // Broken M on the forehead, curved lines from the outer eye, shorter
    // transverse bars on the cheeks. The tuxedo has no tabby markings.
    const brow =
      gaussian((fan - 4 - y * 0.31 - 8 * gaussian((y - 14) / 6)) / 3.6) * smooth(y, 3, 14)
    const temple = gaussian((a - 21 - y * 0.43 - noise) / 3.8) * smooth(y, 9, 22)
    const crown = gaussian((z + 0.09 * y + noise) / 3.9) * smooth(y, 13, 28)
    const cheekSlope = y - 0.35 * (a - 36) + 6 * sin(0.112 * a) + 0.42 * noise
    const cheek =
      smooth(a, 26, 40) *
      Math.max(
        gaussian((cheekSlope - 4) / 3.5),
        0.94 * gaussian((cheekSlope + 7) / 3.2),
        0.66 * gaussian((cheekSlope + 19) / 4),
      )
    const stripe = Math.max(cheek, brow, temple, crown) * (0.96 + 0.04 * sin(0.28 * y + 0.41 * z))
    const eyelid = gaussian((a - eyeGap) / 14) * gaussian((y - 1) / 10.9)
    const cheekLight = gaussian((y + 10 - 0.14 * (a - 30)) / 4) * gaussian((a - 31) / 13)
    const browLight = gaussian((y - 11 - 0.2 * (a - 20)) / 4.9) * gaussian((a - 21) / 13)
    const bridge = abs(z + [1, -1.1, 0, 0.25][index] + noise)
    const blazeHalf =
      [10.4, 9, 0, 7.2][index] * Math.pow(Math.max(0, (coat.blaze - y) / (coat.blaze + 1)), 0.77)
    const patchEdge =
      [-8, -10, -21, -10][index] - [0.17, 0.23, 0.33, 0.25][index] * a + noise + 2.5 * sin(0.17 * a)
    const blaze =
      (1 - smooth(bridge, blazeHalf - 2, blazeHalf + 2.5)) *
      (1 - smooth(y, coat.blaze - 3, coat.blaze + 1))
    const patch = 1 - smooth(y, patchEdge - 5, patchEdge + 7)
    const whitePatch = plain
      ? 0.44 * gaussian((y + 23) / 8) * gaussian(a / 22) +
        0.3 * patch +
        0.32 * gaussian((y + 34) / 7) * gaussian(a / 23)
      : Math.max(blaze, patch)
    const luminance =
      0.74 +
      0.29 * smooth(y, -46, 2) -
      0.55 * eyelid +
      0.38 * browLight -
      0.26 * gaussian((y + 32) / 2.7) * gaussian(a / 25) +
      0.044 * noise
    const shade = 1 - 0.23 * smooth(y, 17, 37) * smooth(a, 14, 30) - 0.18 * smooth(-y, 30, 48)
    const tint = color(luminance * shade, whitePatch * front, stripe)
    const crease = gaussian((y + 31.5 - 0.0027 * a * a) / 1.85) * gaussian(a / 21)
    tint.multiplyScalar(1 - 0.56 * crease - 0.16 * gaussian(a / 2.7) * gaussian((y + 25) / 5.6))
    const tear =
      gaussian((a - eyeGap + width + 1 + (y + 1) * 0.32) / 2.8) * gaussian((y + 3.2) / 5.1)
    tint.lerp(umber, 0.72 * tear)
    if (index > 0)
      tint.lerp(cheekHighlight, front * (0.52 * cheekLight + 0.22 * browLight))
    return tint
  }
  const skullU = 80,
    skullV = 52
  head.sheet(skullU, skullV, skullPoint, mask)
  for (let i = 0; i < 104;) {
    const s = i % 2 ? 1 : -1
    const [x, y, z] = skullPoint(0.5 + s * (0.105 + 0.235 * rand()), 0.195 + 0.48 * rand())
    if (abs(z) < eyeGap + width + 3) continue
    i++
    const w = 1.1 + rand() * 3.8,
      h = 1.5 + rand() * 4.5
    head.sheet(
      1,
      1,
      (u, q) => [
        x - 1 + q * 3,
        y - 0.5 - q * h + (1 - q) * (u - 0.5) * 0.95,
        z + s * (q * w - 0.5),
      ],
      mask(x, y, z).multiplyScalar(0.8 + 0.28 * rand()),
    )
  }

  // Soften the border of the jaw where the fur overlaps the chest.
  for (let i = 0; i < 84;) {
    const s = i % 2 ? 1 : -1
    const [x, y, z] = skullPoint(0.5 + s * (0.07 + 0.26 * rand()), 0.045 + 0.26 * rand())
    if (abs(z) < 18 || x < 1) continue
    i++
    const fall = (0.7 + rand() * 3.9) * smooth(abs(z), 16, 36),
      sweep = rand() * 2.6
    head.sheet(
      1,
      1,
      (u, v) => [x - 0.42 + v * 0.64, y - v * fall, z + s * v * sweep + (u - 0.5) * (1 - v) * 0.82],
      mask(x, y, z).multiplyScalar(0.38 + 0.32 * rand()),
    )
  }

  // Sweep a cupped pinna. The two folds stand proud of the shaded concha
  // and roll into the back of the ear. The broad roots nest in the temples.
  for (const s of [-1, 1]) {
    const ear = batch([1, 25, s * 36])
    const h = [61, 68, 61, 59][index] + s * [1.5, -1, 2, 1][index]
    function pinna(u, v) {
      const t = tau * (u - 0.5)
      const w = sin(t)
      const rim = cos(t)
      const r = (1 - v) ** 0.68 * (0.76 + 0.28 * smooth(v, 0, 0.28))
      const a = 31 + 18 * v + 27 * w * r
      const cup = 18 * rim - 26 * Math.max(0, rim) ** 4
      return [9 - 15 * v + (cup - 8 * w) * r, 12 + h * v + 3.4 * w * r, s * a]
    }
    const earTone = rgb(index === 0 ? 0xb38079 : 0xd6998e), pink = new T.Color()
    function pinnaColor(x, y, z, u, v) {
      const rim = abs(u - 0.5)
      const inside =
        (1 - smooth(rim, 0.119, 0.185)) * smooth(v, 0.065, 0.34) * (1 - smooth(v, 0.8, 0.985))
      pink.copy(earTone).multiplyScalar(
        0.15 + 0.56 * v + 0.15 * sin(24 * u + 3 * v),
      )
      return color(0.73 + 0.21 * v, 0.07 * gaussian((rim - 0.17) / 0.026)).lerp(pink, inside)
    }
    ear.sheet(28, 18, pinna, pinnaColor)
    for (let i = 0; i < 72; i++) {
      const side = i % 3 ? -1 : 1
      const v = 0.25 + rand() * 0.63
      const [x, y, z] = pinna(0.5 + side * (0.112 + 0.081 * rand()), v)
      const reach = (0.85 - v * 0.72) * (3 + rand() * 14)
      const fall = rand() * 9 - 5
      ear.sheet(
        1,
        1,
        (u, q) => [
          x + 0.4 + q * 1.7,
          y + fall * q + (u - 0.5) * (1 - q) * 1.1,
          z - s * side * reach * q,
        ],
        color(0.71 + rand() * 0.34, rand() ** 2 * 0.58),
      )
    }
    const bone = ears[s < 0 ? 1 : 0]
    const shell = fit(ear.finish(),faceSize)
    rig.add(bone,null,shell)
    rig.fringe(bone,coat.fur,shell,'ear')
  }

  // The iris texture is computed once. Use the same image for both eyes,
  // projected in head space so that their catchlights point the same way.
  const eyes = batch()
  const limbus = rgb(0x352c28), glint = rgb(0xffffff)
  const cant = [1.12, 1.46, 1.21, 1.23][index]
  for (const s of [-1, 1]) {
    eyes.sheet(
      26,
      14,
      (u, v) => {
        const f = 2 * u - 1
        const z = s * (eyeGap + width * f)
        const round = (1 - f * f) ** (0.615 - 0.12 * f)
        const y = 1.65 + cant * f + height * round * (v - 0.5 + 0.022 * f)
        return [profile(y, z) + 0.7 + 3.25 * round * 4 * v * (1 - v), y, z]
      },
      (x, y, z, u, v) => {
        const edge = Math.min(v, 0.78 * (1 - v), 1.4 * u, 1.1 * (1 - u))
        const shade = 1 - 0.37 * smooth(v, 0.59, 0.96)
        return sample.copy(limbus)
          .lerp(glint, smooth(edge, 0.02, 0.096))
          .multiplyScalar(shade)
      },
      (x, y, z) => [0.5 + (z - s * (eyeGap - 0.36)) / 30, 0.5 + (y - 1.6) / 30],
    )
  }
  const iris = eyes.finish(false)
  const vertices = iris.attributes.position
  const closed = vertices.clone()
  for (let i = 0; i < vertices.count; i++) {
    const z = vertices.getZ(i)
    const f = (abs(z) - eyeGap) / width
    const y = 1.5 + cant * f - 3.6 * (1 - f * f) + 0.058 * vertices.getY(i)
    closed.setXYZ(i, profile(y, z) + 0.7, y, z)
  }
  // The dark interior tapers to the two lip corners. Pull the lower jaw
  // down to reveal the tongue while the paired whisker pads stay in place.
  const lipY = (z) => -30.7 - 1.55 * sin(abs(z) * 0.18) - 0.045 * abs(z)
  const lips = batch([60, -31, 0])
  const lip = rgb(0x26151b), tongueTone = rgb(0xe08487)
  lips.sheet(
    28,
    14,
    (u, v) => {
      const a = 2 * u - 1,
        z = 12 * a
      const y = lipY(z) - 13.6 * v * sqrt(1 - a * a)
      return [profile(lipY(z), z) + 0.66 - 8.5 * v, y, z]
    },
    (x, y, z, u, v) => {
      const tongue = gaussian(z / 7.4) * gaussian((v - 0.78) / 0.148)
      return sample.copy(lip).lerp(tongueTone, tongue)
    },
  )
  rig.add(mouth, null, fit(lips.finish(),faceSize))
  const leather = rgb(plain ? 0x986459 : 0xed999a), nostrilTone = rgb(0x422725)
  head.sheet(
    28,
    14,
    (u, v) => {
      const f = 2 * u - 1
      const z = f * (1.2 + 7.6 * v + 2.5 * sin(v * PI))
      const y =
        -24 + 10 * v + 3.8 * f * f * (1 - v) - 1.72 * f * f * v - 0.66 * gaussian(f / 0.32) * v
      const tip = 0.58 + 3.6 * sin(PI * v) ** 0.59 * (1 - 0.54 * f * f) + 1.2 * sin(PI * u)
      return [profile(y, z) + tip, y, z]
    },
    (x, y, z, u, v) => {
      const nostril =
        gaussian((abs(z) - 5.94) / 1.65) * gaussian((y + 18 + 0.4 * (abs(z) - 5.7)) / 1.03)
      return sample.copy(leather)
        .multiplyScalar(0.42 + 0.55 * v - 0.16 * gaussian(z / 1.1))
        .lerp(nostrilTone, Math.min(1, 1.7 * nostril))
    },
  )
  const onFace = (y, z, lift = 0.38) => [profile(y, z) + lift, y, z]
  const line = plain ? 0x372b27 : 0x673e3a
  for (const s of [-1, 1]) {
    head.strand(
      [0, 4, 9, 13, 17.5].map((a) => onFace(lipY(a), s * a)),
      (t) => 0.64 - 0.5 * t,
      line,
      12,
      5,
    )
    // Three staggered rows of follicles, long hairs at the back of
    // the pad and finer, shorter hairs toward the nose.
    for (let i = 0; i < 12; i++) {
      const row = i % 3
      const col = Math.floor(i / 3)
      const z = 9.4 + col * 3.9 + 1.35 * row
      const y = -23.4 - row * 2.64 + 1.6 * col + rand()
      const start = onFace(y, s * z)
      head.oval(start, [0.56, 0.37, 0.73], plain ? 0x736153 : 0xb9a391, 4)
      const dy = 7.6 - 7 * row + rand() * 6
      const end = 69 + 10.5 * col + rand() * 10
      head.strand(
        [
          start,
          [start[0] + 2.5, y + dy * 0.43, s * (z + 15)],
          [51 - 2 * row, y + dy * 1.24, s * (end * 0.77)],
          [30 - 3 * col, y + dy * 1.33 - 7 * rand(), s * end],
        ],
        (t) => 0.35 * (1 - 0.9 * t),
        i % 5 ? 0xfff9eb : 0x8f8274,
        9,
        3,
      )
    }
    for (let i = 0; i < 3; i++) {
      const y = 13 + i * 2,
        z = s * (24 + i * 3)
      head.strand(
        [onFace(y, z), [45, 23 + i * 2, s * (33 + 5 * i)], [31, 40 - i * 2, s * (45 + i * 7)]],
        (t) => 0.21 * (1 - 0.95 * t),
        0xd2c8bb,
        6,
        3,
      )
    }
  }
  head.strand([onFace(lipY(0), 0), onFace(-27, 0), onFace(-23.6, 0)], 0.42, 0x955e59, 6, 4)
  const face = head.finish()
  // Blend the lower face into a meowing pose. Move the cheeks with the
  // jaw and pull the lips apart to reveal the mouth behind them.
  const skin = face.attributes.position
  const changes = []
  for (let i = 0; i < (skullU + 1) * (skullV + 1); i++) {
    const x = skin.getX(i),
      y = skin.getY(i),
      z = skin.getZ(i)
    if (x <= 10 || y >= -31) continue
    const jaw = smooth(x, 10, 35) * smooth(-y, 31, 38) * gaussian(z / 24)
    const inset =
      smooth(x, 20, 36) * smooth(-y, 31, 34) * gaussian((y + 34.7) / 4.5) * gaussian(z / 17)
    // Fit rotates the face a quarter turn, taking local X into Z.
    // Round the two endpoints exactly as the Float32 positions do.
    const closedY = Math.fround(y * faceSize), closedZ = Math.fround(x * faceSize)
    const dy = Math.fround(y - 9 * jaw) * faceSize - closedY
    const dz = Math.fround(x - 2.6 * jaw - 9 * inset) * faceSize - closedZ
    if (abs(dy) + abs(dz) > .0001) changes.push({ k:i*3+1, y:closedY, z:closedZ, dy, dz })
  }
  fit(face, faceSize)
  const offset = rig.add(skull,null,face,changes)
  return {
    offset, changes,
    eyes: { position:vertices.array, color:iris.attributes.color.array, uv:iris.attributes.uv.array,
      index:iris.index.array, closed:closed.array },
  }
}

// Only the geometry and blend endpoints persist. Each visit gets new
// uniforms, blink weights, gaze and jaw state on the current skeleton.
export function bindExpression(skull, irisMap, { eyes, offset, changes }) {
  const eyeMaterial = new T.MeshBasicMaterial({
    map: irisMap,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(eyes.position, 3))
  geometry.setAttribute('color', new T.BufferAttribute(eyes.color, 3))
  geometry.setAttribute('uv', new T.BufferAttribute(eyes.uv, 2))
  geometry.setIndex(new T.BufferAttribute(eyes.index, 1))
  geometry.morphAttributes.position = [new T.BufferAttribute(eyes.closed, 3)]
  const iris = new T.Mesh(geometry, eyeMaterial)
  iris.name = 'Irides'
  iris.rotation.y = -PI/2
  iris.scale.setScalar(faceSize)
  // Pick through to the skinned face, including during a blink.
  iris.raycast = () => {}
  skull.add(iris)

  let previous = 0
  return (time, closed, jaw, position, markJaw) => {
    iris.morphTargetInfluences[0] = closed
    irisMap.repeat.y = 1 - .95 * closed
    irisMap.offset.set(.022*sin(time*.83)+.013*sin(time*1.7),.013*cos(time*.64)+.38*closed)
    eyeMaterial.color.setScalar(1 - .97 * closed ** 4)
    if (jaw === previous) return
    previous = jaw
    const start = offset*3
    for (const { k, y, z, dy, dz } of changes) {
      position.array[start+k] = y + jaw*dy
      position.array[start+k+1] = z + jaw*dz
    }
    position.clearUpdateRanges()
    position.addUpdateRange(start + changes[0].k,changes.at(-1).k-changes[0].k+2)
    markJaw()
  }
}
