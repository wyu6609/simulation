import * as THREE from 'three'
import { ferrySchedule, jerseyBerth as berth } from './ferrySchedule.js'
import { stationCrowd, stationRoles } from './promenadeCrowd.js'

// Plan coordinates match the promenade. Y = 0 at the quay, -2 at water.
// The long straight side of the ferry makes contact at d=160.6.
const deck = -.62
// Near/far depth and elevation, shared by the moving bridge and its riders.
const plate = new THREE.Vector4(157.53,161.97,deck+.025,-.235)
const SLIDING = 128
const blue = 0x235474, white = 0xe3e8e6, steel = 0x8299a3, rubber = 0x242932, gold = 0xf6af3a
const DECK = 2, LIGHT = 6, GLASS = 7, METAL = 9

// Inclined, twin gangways with common hinges and a central handrail. The
// truss members share the ramp's height function, including the end shoes.
function gangways({ face, box }) {
  const at = (x,d,h=0) => [x,d,deck*(d-132)/18+h]
  for (const [a,b] of [[36,41],[41,46]]) {
    face(0x9eaaae,DECK,at(a,132),at(b,132),at(b,150),at(a,150))
    for (const x of [a+.38,b-.38]) {
      face(gold,0,at(x,132,.02),at(x+.11,132,.02),at(x+.11,150,.02),at(x,150,.02))
    }
    for (const d of [132.14,149.86]) {
      face(steel,METAL,at(a,d-.12,.04),at(b,d-.12,.04),at(b,d+.12,.04),at(a,d+.12,.04))
    }
  }
  for (const x of [36.1,41,45.9]) {
    const strip = (color,d0,y0,d1,y1,h) =>
      face(color,0,at(x,d0,y0),at(x,d1,y1),at(x,d1,y1+h),at(x,d0,y0+h))
    strip(blue,132,-.34,150,-.34,.45)
    strip(white,132,1.19,150,1.19,.15)
    face(white,0,at(x-.09,132,1.34),at(x+.09,132,1.34),at(x+.09,150,1.34),at(x-.09,150,1.34))
    for (let i=0;i<6;i++) {
      const d = 132+3*i
      strip(steel,d,.08,d+1.5,1.12,.13)
      strip(steel,d+1.5,1.12,d+3,.08,.13)
    }
    for (const d of [132.23,149.77]) {
      const y = at(x,d)[2]
      box(blue,x,d,y-.18,.4,.44,1.64)
      box(gold,x,d,y+1.46,.43,.47,.12,LIGHT)
    }
  }
}

function pier({ top, wall, box, face }, mobile) {
  // Exposed concrete floats with sacrificial dark rubbing strakes.
  box(rubber,59,155,-2.29,50,10,.75,0,false)
  box(steel,59,155,-1.54,50,10,.72,0,false)
  box(blue,59,155,-.82,50,10,.2,0,false)
  top(0xb7ada1,DECK,34,84,150,160,deck)
  for (const [a,b] of [[34.3,52.15],[54.45,83.7]]) {
    top(gold,0,a,b,158.85,159.07,deck+.018)
  }
  function railing(x,d,u,v) {
    const n = Math.ceil(Math.hypot(u-x,v-d)/(mobile ? 3.8 : 2.7))
    const dx = (u-x)/n, dd = (v-d)/n
    for (const y of [.38,1.06]) {
      wall(blue,0,x,d,u,v,deck+y,deck+y+.12)
    }
    for (let i=0;i<=n;i++) {
      const px = x+dx*i, pd = d+dd*i
      wall(steel,0,px-.08,pd,px+.08,pd,deck,deck+1.18)
    }
  }
  railing(34.2,150.2,35.85,150.2)
  railing(46.16,150.2,83.8,150.2)
  for (const x of [34.22,83.78]) railing(x,150.4,x,159.56)
  for (const x of [34.78,49.4,81.9]) {
    box(blue,x,158.44,deck,.2,.2,3.85)
    box(white,x,158.44,deck+3.85,.34,.34,.75,LIGHT)
    box(blue,x,158.44,deck+4.6,.44,.44,.12)
  }

  // Transfer plate bridges the height difference to the open aft deck.
  const p = (x,far,h=0) => [x,far ? plate.y : plate.x,(far ? plate.w : plate.z)+h]
  face(steel,SLIDING+METAL,p(52.2,false),p(54.4,false),p(54.4,true),p(52.2,true))
  for (const x of [52.2,54.4]) {
    face(gold,SLIDING,p(x,false,-.14),p(x,true,-.14),p(x,true,.06),p(x,false,.06))
    face(white,SLIDING,p(x,false,1),p(x,true,1),p(x,true,1.1),p(x,false,1.1))
    for (const far of [true,false]) {
      face(blue,SLIDING,p(x-.07,far),p(x+.07,far),p(x+.07,far,1.05),p(x-.07,far,1.05))
    }
  }
}

// Three barrel-vaulted, standing-seam roofs with continuous clerestories,
// blue fascias, metal ribs and a row of dock lights under each spring line.
function shelter({ face, box, wall }, falloff, mobile) {
  const y = 3.38
  for (let i=0;i<3;i++) {
    // The boarding court between the two covered waiting bays stays
    // open to the sky, so the queue is visible from the apartments.
    const panels = i===1 ? [[149.55,151.1,white,METAL]] : [
      [149.55,152.68,white,METAL],[152.68,154.16,0x8da4b5,GLASS],[154.16,157.25,white,METAL],
    ]
    const l = 35+i*13.6, r = l+13.6
    const arc = t => y + 1.62*Math.sin(t*Math.PI)
    const ribs = mobile ? 6 : 10
    for (let j=0;j<ribs;j++) {
      const a = l+(r-l)*j/ribs, b = l+(r-l)*(j+1)/ribs
      const h = arc(j/ribs), k = arc((j+1)/ribs)
      for (const [d,e,col,kind] of panels) {
        face(col,kind,[a,d,h],[b,d,k],[b,e,k],[a,e,h])
      }
      face(blue,0,[a,149.55,h-.3],[b,149.55,k-.3],[b,149.55,k],[a,149.55,h])
      if (j%2) wall(steel,0,a,149.55,a,panels.at(-1)[1],h,h+.13)
    }
    for (const x of [l+.45,r-.45]) {
      box(blue,x,153.4,y-.19,.3,7.63,.22)
      for (const d of [150.9,156.76]) {
        box(steel,x,d,deck,.27,.27,y-deck)
        box(white,x,d,y-.53,.34,.34,.35,LIGHT)
        falloff(x,d,4,4,.78,1)
      }
    }
    for (const x of [l+1,l+5,l+9,l+13]) falloff(x,153.4,7,7,.56)
  }
}

// The mooring units have the same spacing as the straight part of the
// hull. Their elastomer faces meet the ship without intersecting its deck.
function fittings(surfaces, material) {
  const { box, geometry } = surfaces(true)
  box(rubber,0,.3,-1.88,1.12,.6,1.58)
  for (const side of [-1,1]) box(steel,side*.39,.29,-.3,.13,.55,.09,METAL)
  box(blue,0,-.48,deck,.85,.58,.12)
  box(gold,0,-.48,deck+.12,.35,.38,.55)
  box(gold,0,-.48,deck+.67,.66,.52,.14)
  const stations = [36,40,44,48,55.2,59.2,63.2,67.2,71.2,75.2,79.2,83.2]
  const units = new THREE.InstancedMesh(geometry(),material,stations.length)
  units.name = 'Rubber fenders and mooring bollards'
  const matrix = new THREE.Matrix4(), tint = new THREE.Color(0xffffff)
  stations.forEach((x,i) => {
    units.setMatrixAt(i,matrix.makeTranslation(x,0,-160))
    units.setColorAt(i,tint)
  })
  return units
}

// One instanced draw, with opposing one-way lanes and a short queue in
// the lee of the canopy. Speeds are in m/s, independent of the frame rate.
function passengers(sky) {
  const { WALK, COMMUTE, WAIT } = stationRoles
  const people = []
  const coats = [0xe3b77d,0x1e3751,0xb64626,0x313643,0x257a89,0x88436d,0x224d67,0xe3e2e7]
  function add(x,d,dx,dd,offset,speed,role,transfer=false) {
    const i = people.length
    people.push({
      path:[x,-d,dx,-dd], trip:[offset,speed/Math.hypot(dx,dd),transfer ? -2 : -1],
      style:[role,.99+.08*Math.cos(i*2.7),.5+.45*Math.sin(i),i*1.84],
      jacket:new THREE.Color(coats[i%coats.length]).toArray(),
      hair:new THREE.Color(i%3 ? 0x362526 : 0x9b7755).toArray(),
    })
  }
  for (let i=0;i<8;i++) {
    add(38.25+.72*Math.sin(i),131.7,0,21.7,i/8,1.12,i%3 ? COMMUTE : WALK)
    add(43.29+.86*Math.cos(i),153.4,0,-21.7,(i+.5)/8,1.29,i%2 ? WALK : COMMUTE)
  }
  for (let i=0;i<12;i++) {
    add(45,154.4+.41*Math.sin(i),35,0,i/12,1.2,COMMUTE)
    if (i<8) add(36.7+i*1.61,157.74+.28*Math.cos(i),.12,1,0,0,WAIT)
  }
  for (const x of [68,77.1]) {
    add(x,151.96,.9,.22,0,0,WAIT)
    add(x+1.04,152.27,-1,-.32,0,0,WAIT)
  }
  // Two lanes across the aft ramp. Unload before boarding, staggered
  // in pairs. Each group disappears under cover or into the cabin.
  for (let i=0;i<6;i++) {
    const x = i%2 ? 53.74 : 52.86
    const pair = Math.floor(i/2)
    add(x,164.6,0,-8.8,2+.72*pair+.10*(i%2),1.63,COMMUTE,true)
    add(x,155.8,0,8.8,9.1+1.06*pair+.16*(i%2),1.39,COMMUTE,true)
  }
  // Lower graphics levels reduce the tail of the instance list. Preserve
  // the twelve timed transfers before thinning the general foot traffic.
  people.unshift(...people.splice(-12))
  const bounds = new THREE.Box3(new THREE.Vector3(36,-.75,-166),new THREE.Vector3(81,2.32,-131))
  const mesh = stationCrowd(sky,[132,18,deck,berth.tide],people,bounds)
  mesh.material.defines.FERRY_PERIOD = ferrySchedule.period.toFixed(1)
  mesh.material.uniforms.plate = { value: plate }
  return mesh
}

export function buildFerryLanding({ batch, sky, surfaces, falloff, mobile, material }) {
  // Piles are fixed in the river bed. The float rises between them. The
  // shared shader keeps the assembly aligned without touching frozen world
  // matrices or allocating animation state for individual poles and rails.
  for (const x of [34.8,48,65.5,83]) {
    batch.box(rubber,x,149.4,-2.32,.75,.75,4.8)
    batch.box(white,x,149.4,2.48,.81,.81,.68)
    batch.box(blue,x,149.4,3.16,.84,.84,.15)
  }
  const { period, dwell } = ferrySchedule
  const afloat = new THREE.ShaderMaterial({
    side: material.side, toneMapped: false, uniforms: material.uniforms,
    vertexShader: 'uniform float time;\n' + material.vertexShader.replace(
      'point = (modelMatrix * p).xyz;', `
      // The high bit of the finish byte tags telescoping bridge pieces.
      // Their outer end slides clear of the hull before departure.
      if (surface > 127.5) {
        surface -= 128.;
        if (p.z < -160.) {
          float localTime = mod(time,${period.toFixed(1)});
          float folded = 1. - smoothstep(0.,1.5,localTime)
                       + smoothstep(${(dwell-3).toFixed(1)},${(dwell-1).toFixed(1)},localTime);
          p.z += folded * ${plate.y - 159.65};
          p.y -= folded * ${plate.w - plate.z};
        }
      }
      p.y += ${berth.tide}*sin(time*.86)*clamp((-p.z-132.)/18.,0.,1.);
      point = (modelMatrix * p).xyz;`),
    fragmentShader: material.fragmentShader,
  })
  const floats = surfaces()
  gangways(floats)
  pier(floats,mobile)
  shelter(floats,falloff,mobile)
  const landing = new THREE.Group()
  landing.name = 'Floating pontoon'
  const mesh = new THREE.Mesh(floats.geometry(),afloat)
  mesh.name = 'Gangways, pontoon and boarding canopy'
  landing.add(mesh,fittings(surfaces,afloat),passengers(sky))
  return landing
}
