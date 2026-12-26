import * as T from 'three'
import { distantGrid, finishSurface } from './companionLod.js'
import { surfaceMaps } from './surfaceMaps.js'

const { sin, cos, PI } = Math
const { smoothstep, lerp } = T.MathUtils

// The left half carries fine pigment streaks on the continuous underlayer.
// The right adds separated fibres, wispy edges and staggered tips to cards.
// Keep all four channels linear, including when transcoded from KTX2.
export function createHairMaps() {
  const size = 256, pixels = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const v = j / (size - 1)
    const x = (i % 128) + 2.6 * sin(7 * v + i * .05) + 1.4 * cos(13 * v + i * .071)
    const fibre = sin(2.41 * x) * cos(.68 * x + v)
    const ribbon = cos(.32 * x - 1.7 * v)
    const light = 173 + 32 * fibre + 24 * ribbon + 18 * sin(1.37 * x + 2.6 * v)
    const edge = Math.abs(x - 64) / 64
    const thin = smoothstep(edge, .47, .97)
    const taper = smoothstep(v, .77, 1.04)
    const coverage = .98 - thin * .75 - taper * .68 + .38 * fibre + .22 * ribbon
    const k = (j * size + i) * 4
    pixels[k] = light
    pixels[k+1] = light * .975
    pixels[k+2] = light * .965
    pixels[k+3] = i < 128 ? 255 : Math.round(255 * T.MathUtils.clamp(coverage, 0, 1))
  }
  const map = new T.DataTexture(pixels, size, size)
  map.name = 'hair-atlas'
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.anisotropy = 4
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return { map }
}

// Head-local millimetres. Trace the crown from a slightly off-centre part,
// open up around the temples, then gather behind the shoulder blades.
// Each section gives height, front, back, half-width and hairline angle.
const flow = [
  [121, 81.9, 82.1, .1, 0], [119, 54, 116, 25, 0], [113, 31, 140, 43, 0],
  [106, 17, 157, 55, 0], [96, 6, 174, 66, 0], [83, 1, 183, 74, 0],
  [72, -4, 188, 80, .36], [60, -8, 192, 85, .49], [43, -11, 195, 89, .65],
  [21, -13, 197, 92, .79], [0, -11, 199, 95, .91], [-22, -9, 200, 98, .98],
  [-47, -7, 199, 100, 1.04], [-72, -3, 199, 102, 1.12],
  [-91, 0, 199, 105, 1.23], [-110, 3, 200, 108, 1.38],
  [-134, 45, 203, 111, 1.65], [-163, 95, 207, 116, 1.91],
  [-191, 128, 209, 123, 1.97], [-219, 134, 211, 129, 1.99],
  [-245, 137, 218, 132, 2.01], [-273, 136, 221, 135, 2.02],
  [-301, 137, 226, 139, 2.04], [-331, 139, 231, 141, 2.05],
  [-355, 138, 235, 140, 2.06], [-387, 136, 241, 137, 2.09],
  [-410, 131, 244, 132, 2.12], [-444, 124, 250, 125, 2.22],
]
const last = flow.length - 1

function sweep(u, row, side, raise = 0) {
  let [y, front, back, w, start] = flow[row]
  const drape = smoothstep(-y, 64, 327)
  const tuck = side < 0 ? smoothstep(-y, -52, 11) * (1 - smoothstep(-y, 42, 123)) : 0
  const a = lerp(start + .54 * tuck, PI, u)
  // Keep both halves coincident along the centre line, including at the tips.
  const part = -6 * (1 - u) ** 2 * smoothstep(w, 0, 62)
  // Offset neighbouring curls so the outline rolls independently of the
  // raised ribbons. All displacement is baked into the original grid.
  const phase = u * 19 + side * (1 - u) - y * .021
  const wave = drape * (6 * cos(phase) + 11 * sin(y * .036 - 5 * u + side * (1 - u)))
  const arc = smoothstep(w, 3, 75) * (2.3 * cos(u * 43 - y * .013) + .8 * sin(u * 84 - y * .019))
  const radius = arc + wave + raise
  const x = lerp(front, back, .5 * (1 - cos(a))) - radius * cos(a) - 18 * drape
  const z = part + side * ((w + radius) * sin(a) + drape * (1 - u) * (32 + 9 * sin(y * .036)))
  y += 7 * sin(a) ** 2 * smoothstep(y, 61, 112) * smoothstep(w, 3, 50)
  y += drape ** 4 * (56 * (1 - u) ** 2 + 10 * sin(phase * 2) + 4 * sin(81 * u))
  return [x, y, z]
}

// Narrow, cambered strips. The taper follows the guide, so discarded
// fragments stay close to the strand edges even when the tip curls.
function fringe(sheet, side, path, width, tone, turn = 0) {
  const curve = new T.CatmullRomCurve3(path.map(([x,y,z])=>new T.Vector3(x,y,side*z - 4)))
  const rows = 4 * (path.length - 1)
  const centers = curve.getPoints(rows)
  const tangents = centers.map((_,j)=>curve.getTangent(j / rows))
  sheet(width < 4 ? 2 : 5, rows, tone, true, (u,v,j) => {
    const t = tangents[j]
    const a = turn + .34 * sin(v * 6)
    const across = new T.Vector3(sin(a),0,side*cos(a))
    across.addScaledVector(t,-t.dot(across)).normalize()
    const normal = t.clone().cross(across).multiplyScalar(side)
    const taper = (.42 + .58 * smoothstep(v,0,.17)) * (1 - .96 * smoothstep(v,.53,1))
    const h = 2 * u - 1
    return centers[j].clone().addScaledVector(across,h * width * taper)
      .addScaledVector(normal,(1 - h*h) * width * .37 * taper).toArray()
  })
}

function hairGeometry() {
  const vertices = [], colors = [], uv = [], full = [], distant = []
  function sheet(nx, ny, tone, card, point) {
    const first = vertices.length / 3
    distantGrid(full,first,nx,ny,1)
    // Loose single fibres fall below the size of a pixel at this scale.
    if (!card || nx >= 4) distantGrid(distant,first,nx,ny,card ? 2 : 3,card ? 2 : 1)
    const c = new T.Color(tone)
    for (let j=0;j<=ny;j++) for (let i=0;i<=nx;i++) {
      const u=i/nx, v=j/ny
      const [x,y,z] = point(u,v,j)
      vertices.push(.001*x,.001*y,.001*z)
      uv.push((card ? .515 : .016) + u*.468, .015 + .97*v)
      // Caramel glints along the ridges, deeper roots at the part.
      const pigment = card ? .85 + .7*u*(1-u) : .86 + .31*cos(43*u - y*.013) + .12*sin(103*u - y*.015)
      const shade = pigment * (.7 + .3*smoothstep(-y,-116,-55))
      colors.push(c.r*shade,c.g*shade,c.b*shade)
    }
  }
  for (const s of [-1,1]) {
    sheet(58,last,0x402b23,false,(u,v,j)=>sweep(u,j,s))
    sheet(2,last-5,0x2c1c18,false,(u,v,j)=>sweep(0,j+5,s,-u*(1+13*smoothstep(j,0,4))))
    // Raised, staggered sections break up the broad sweep. Most of the
    // scalp has just one layer and the scattered strips share its draw.
    for (let k=0;k<8;k++) {
      const start = 4 + k%4
      sheet(4,last-start,k%3===0 ? 0x5d3c2b : 0x463027,true,(u,v,j)=>{
        const mid = .044 + k * .126 + .014 * v * sin(v*10 + k + s)
        const lateral = .039 * (2*u-1) * (1 - .87*smoothstep(v,.69,1))
        const lift = -2.3 + smoothstep(v,.1,.46) * (3 + (3 + 2*sin(v*11+k))*sin(PI*u))
        const p = sweep(Math.max(0,mid+lateral),start+j,s,lift)
        p[1] -= v**6 * (17 + 17*cos(k*11 + s))
        return p
      })
    }
    const tuck = s<0 ? 1 : 0
    fringe(sheet,s,[[53,102,4],[13,84,22],[-5,63,45],[5,38,64],[18+18*tuck,22,78],
      [34+44*tuck,9,85],[46+56*tuck,-35,95],[57+41*tuck,-79,102],
      [85+42*tuck,-117,109],[147,-155,115],[186,-221,133]], 13,0x493025,.34)
    fringe(sheet,s,[[53,101,5],[12,80,18],[-6,63,39],[-5,41,50],[1,21,64],
      [14,-5,73],[18,-36,79],[8,-74,74],[20,-105,82]], 4.8,0x5b3929,.09)
    fringe(sheet,s,[[32,91,8],[4,74,22],[-8,51,41],[-5,23,56],
      [7,-8,69],[11,-45,74],[3,-65,71]], 1.6,0x65422e)
    fringe(sheet,s,[[16,89,21],[11,65,44],[17,42,68],[50,23,85],[91,-7,97],
      [113,-56,104],[111,-96,102],[166,-143,125],[195,-192,140],
      [178,-252,148],[220,-318,153],[193,-377,134]], 19,0x4c3125,1.22)
    if (s===1) {
      // Loose S-shaped lock rests in front of her far shoulder.
      fringe(sheet,s,[[24,44,70],[18,16,85],[26,-25,96],[4,-70,103],
        [10,-105,107],[-22,-153,118],[-45,-207,134],[-26,-254,115],
        [-48,-299,132],[-32,-345,113]], 26,0x442c22,.52)
      fringe(sheet,s,[[17,8,83],[13,-37,86],[-5,-80,95],[3,-117,102],
        [-33,-163,111],[-52,-213,126],[-34,-259,111],[-55,-313,122]], 8,0x573727,.41)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv', new T.BufferAttribute(Uint16Array.from(uv,x=>Math.round(65535*x)),2,true))
  finishSurface(geo,full,distant)
  // Smooth the anisotropic highlight across adjoining panels using only
  // the full-resolution surface when calculating the tangent frame.
  geo.addGroup(0,full.length,0)
  geo.computeTangents()
  geo.clearGroups()
  // Pack the unit vectors once. Normalized attributes are decoded by the
  // GPU and halve the storage for the normal and tangent frame.
  for (const name of ['normal','tangent']) {
    const {array,itemSize} = geo.attributes[name]
    const data = Int16Array.from(array,x=>Math.round(32767*x))
    geo.setAttribute(name,new T.BufferAttribute(data,itemSize,true))
  }
  return geo
}

export function createHairGeometry() {
  const geo = hairGeometry()
  const p = geo.attributes.position
  const bones = new T.BufferAttribute(new Uint8Array(p.count*4),4)
  const weights = new T.BufferAttribute(new Uint8Array(p.count*4),4,true)
  const sway = p.clone(), rest = p.clone()
  for (let i=0;i<p.count;i++) {
    const shoulder = smoothstep(-p.getY(i), .054, .177)
    const tips = smoothstep(-p.getY(i), .071, .45)
    const back = smoothstep(p.getX(i), .04, .11)
    bones.setY(i,1)
    weights.setXY(i,1-shoulder,shoulder)
    sway.setXYZ(i,.028*tips,.009*tips,.047*tips)
    rest.setXYZ(i,(.172-p.getX(i))*shoulder*back,.047*tips*back,T.MathUtils.clamp(p.getZ(i)/.05,-1,1)*.012*tips*back)
  }
  geo.setAttribute('skinIndex',bones)
  geo.setAttribute('skinWeight',weights)
  geo.morphTargetsRelative = true
  geo.morphAttributes.position = [sway,rest]
  return geo
}

export function addHair(head, geo) {
  // U runs across each ribbon. Stretch the specular lobe across the
  // fibres and leave the fine vertical colour streaks in the albedo.
  const material = new T.MeshPhysicalMaterial({
    ...surfaceMaps('hair',createHairMaps), vertexColors:true,
    side:T.DoubleSide, alphaTest:.46, roughness:.59, anisotropy:.64,
    specularColor:0xf8dcc7, specularIntensity:.43,
  })
  const hair = new T.SkinnedMesh(geo,material)
  hair.name = 'Companion hair'
  head.add(hair)
  head.userData.bindHair = (neck, spine) => hair.bind(new T.Skeleton([neck,spine]),hair.matrixWorld)
  head.userData.motion = (wave,seat) => {
    hair.morphTargetInfluences[0] = wave
    hair.morphTargetInfluences[1] = seat
  }
}
