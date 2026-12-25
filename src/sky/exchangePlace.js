import * as THREE from 'three'
import { buildKatyn } from './katyn.js'

const PAVER = 1, LAWN = 4, LIGHT = 6, METAL = 9, WOOD = 10, GRANITE = 11
const dark = 0x282e34, coping = 0xddd5c6, ash = 0x89837a
const rad = Math.PI/180
const at = (angle, r, h = 0) => [Math.cos(angle*rad)*r,92+Math.sin(angle*rad)*r,h]

// A small cutout atlas, generated once. Each patch has a graduated root
// shadow, curved blades and an optional band of bright blossoms. Bake the
// coverage into mip levels so distant flowers don't flicker during a pan.
function borderAtlas() {
  const n = 64
  const pixels = new Uint8Array(n*n*2*4)
  let seed = 841
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296
  function plot(x,y,v,bloom) {
    if (x<0 || x>=n || y<0 || y>=2*n) return
    const i = (Math.floor(y)*n+Math.floor(x))*4
    pixels[i] = v
    pixels[i+1] = bloom
    pixels[i+2] = 0
    pixels[i+3] = 255
  }
  for (let side=0; side<2; side++) {
    for (let j=0;j<150;j++) {
      const root = 16+random()*32, bend = (root-32)*.67+random()*15-7
      const h = (1-Math.abs(root-32)*.022)*(22+random()*41)
      const tone = 120+random()*128
      for (let y=0;y<h;y++) {
        const x = root+bend*y*y/(h*h)
        for (let k=0;k<3-2*y/h;k++) plot(x+k,y+side*n,tone*(.42+.58*y/h),0)
      }
    }
  }
  for (let i=0;i<63;i++) {
    const x = 7+random()*50, y = 17+random()*31
    const r = 2.5+random()*4, c = 124+random()*129
    for (let u=-6;u<=6;u++) for (let v=-6;v<=6;v++) {
      if (u*u+v*v < r*r) plot(x+u,y+v,c,252)
    }
  }
  const map = new THREE.DataTexture(pixels,n,2*n)
  map.generateMipmaps = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

function foliage(sky, light, plants) {
  // Lean the clumps away from the apartment so their blades remain legible
  // looking almost straight down. Both beds and all flowers share a draw.
  const g = new THREE.PlaneGeometry(1,1)
  g.translate(0,.5,0)
  const m = new THREE.ShaderMaterial({
    uniforms: { ...sky, garden: { value:borderAtlas() }, promenade:{ value:light } },
    toneMapped:false,
    vertexShader: `
      uniform float time,windSpeed;
      uniform vec3 phase;
      varying vec2 st, site;
      varying vec3 tint, irradiance;
      void main() {
        bool blossom = instanceColor.r > instanceColor.g;
        st = vec2(uv.x,.5*uv.y+(blossom ? 0. : .5));
        tint = instanceColor;
        vec3 p = (instanceMatrix*vec4(position,1.)).xyz;
        p.x += position.y*position.y*min(.13,.013*windSpeed)*sin(time*2.+p.z+p.x*.7);
        site = vec2(.5+p.x/512.,-p.z/224.);
        irradiance = phase.x*vec3(.95,1.,.87) + phase.y*vec3(.82,.44,.26) + phase.z*vec3(.07,.11,.19);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D garden, promenade;
      uniform vec3 phase, mist;
      uniform float gloom, fog;
      varying vec2 st, site;
      varying vec3 tint, irradiance;
      void main() {
        vec4 s = texture2D(garden,st);
        vec2 pools = texture2D(promenade,site).rg;
        if (s.a < .34) discard;
        vec3 leaf = st.y<.5 ? mix(vec3(.09,.16,.02),tint,s.g) : tint;
        vec3 lit = irradiance*(1.-.22*gloom) + pools.g*vec3(.69,.34,.12)*(phase.z+.5*phase.y);
        vec3 color = leaf*lit*(.42+s.r)*(1.-.6*pools.r);
        gl_FragColor = vec4(mix(color,mist*mist,.035*fog),1.);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.InstancedMesh(g,m,plants.length)
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), color = new THREE.Color()
  plants.forEach(([x,d,y,w,h,tilt,paint],i) => {
    matrix.makeRotationX(-tilt).scale(scale.set(w,h,1)).setPosition(x,y,-d)
    mesh.setMatrixAt(i,matrix)
    mesh.setColorAt(i,color.set(paint))
  })
  mesh.name = 'Ornamental grasses and flower borders'
  return mesh
}

export function buildExchangePlace(site) {
  const {batch,falloff,lamps,sky,texture,mobile,fitting} = site
  const {face} = batch
  let seed = 706
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296
  const plants = []
  const square = a => at(a,26/Math.max(Math.abs(Math.cos(a*rad)),Math.abs(Math.sin(a*rad))))
  // Shared boundaries, no circular decal under the stone. Alternate the
  // long granite joints where the square paving meets the memorial court.
  for (let a=-180; a<180; a+=5) {
    const b = a+5
    const bed = Math.abs(Math.cos((a+2.5)*rad)) > Math.cos(50*rad)
    const wall = a>=-110 && a< -70
    const ring = (color,kind,r0,h0,r1,h1) =>
      face(color,kind,at(a,r0,h0),at(b,r0,h0),at(b,r1,h1),at(a,r1,h1))
    face(0xd9d4c9,PAVER,[0,92,0],at(a,11.8),at(b,11.8))
    ring(0xabaaa5,PAVER,11.8,0,12,0)
    if (bed) {
      ring(0x685c50,0,12,0,12,.38)
      ring(0xbe7143,WOOD,12,.38,12,.49)
      ring(0xb46839,WOOD,12,.49,12.76,.49)
      ring(0x8b4526,WOOD,12.76,.49,12.96,1.04)
      ring(0xe3a26d,WOOD,12.96,1.04,13.12,1.04)
      ring(0x5a3c2a,WOOD,13.12,1.04,13.12,.65)
      ring(coping,GRANITE,13.12,.65,14,.65)
      ring(ash,0,14,.65,14,.38)
      ring(0x50632c,LAWN,14,.38,22.6,.38)
      for (const r of [12.3,13.7,22.7]) falloff(...at(a+2.5,r).slice(0,2),1.6,2,.46)
      if (a===-50 || a===50 || a===130 || a===-130) {
        const t = a===-50 || a===130 ? a : b
        const direction = t===a ? 1 : -1
        for (const [r,s,h] of [[12,12.76,.49],[12.76,14,.65],[14,22.6,.43]]) {
          face(ash,0,at(t,r),at(t,s),at(t,s,h),at(t,r,h))
        }
        face(coping,0,at(t,14,.43),at(t,22.6,.43),at(t+direction,22.6,.43),at(t+direction,14,.43))
      }
    } else {
      ring(0x838384,PAVER,12,0,12.45,0)
      ring(0xbebcb6,PAVER,12.45,0,wall ? 20.1 : 22.6,0)
      if (wall) {
        ring(0x9e9083,GRANITE,20.1,0,20.1,1.42)
        ring(coping,GRANITE,20.1,1.42,21.1,1.42)
        ring(0x998679,GRANITE,21.1,1.42,21.1,.38)
        ring(0x4c5733,LAWN,21.1,.38,22.6,.38)
        if (a===-110 || b===-70) {
          const t = a===-110 ? a : b
          face(ash,0,at(t,20.1),at(t,21.1),at(t,21.1,1.42),at(t,20.1,1.42))
          face(ash,0,at(t,21.1),at(t,22.6),at(t,22.6,.38),at(t,21.1,.38))
        }
      }
    }
    if (bed || wall) {
      ring(coping,0,22.6,.38,23,.38)
      ring(ash,0,23,.38,23,0)
    } else ring(0x9c9b99,PAVER,22.6,0,23,0)
    face(0xb8b8b4,PAVER,at(a,23),at(b,23),square(b),square(a))
  }

  const greens = [0x5c782f,0x365834,0x657b36,0x38552e,0x5e7c3b,0x405d27,0x526f39]
  const reds = [0xcd1432,0xff5374,0xffb7b5,0xc4144e,0xff3528,0xff775f,0xffdbbe]
  function plant(a,r,w,h,colors) {
    const [x,d] = at(a,r)
    plants.push([x,d,.36,w,h,.59+random()*.55,colors[Math.floor(random()*colors.length)]])
  }
  for (const start of [-50,130]) {
    for (let r=14.6;r<22.5;r+=mobile ? 1.4 : 1.15) {
      for (let a=start+4;a<start+97;a+=mobile ? 3.7 : 3.2) {
        plant(a+random()*1.5,r+random()*.39,1.65+random(),1.12+random()*.86,greens)
      }
    }
    for (let i=0;i<12;i++) {
      const a = start+3+i*8.5
      plant(a,17+1.2*Math.sin(i*1.42),2.5,2.4,[0x929545,0xa6a256,0x758434])
    }
  }
  for (const a of [-50,-130,50,130]) {
    const sign = Math.sign(Math.abs(a)-90)*Math.sign(a)
    for (let k=0;k<8;k++) plant(a+sign*(3+k*1.54),21.95,1.14,1.16,reds)
    for (let r=14.6;r<22.45;r+=.53) {
      plant(a+sign*2.8,r,1.27,1.26,reds)
    }
  }
  for (let a=-109;a< -70;a+=1.6) plant(a,22,1.19,.91+random()*.44,reds)
  for (const a of [-44,-22,0,22,44,136,158,180,202,224]) {
    const [x,d] = at(a,Math.abs(Math.sin(a*rad))>.68 ? 15.4 : 20.9)
    fitting(dark,x,d,.38,.36,.36,.47)
    fitting(dark,x,d,.85,.27,.27,4.11)
    fitting(0xffda89,x,d,4.96,.4,.4,1.45,LIGHT)
    fitting(dark,x,d,6.41,.34,.34,.22)
    lamps.push([x,5.67,-d,0,4.5])
    falloff(x,d,8,8,.94,1)
    falloff(x,d,1,1,.7)
  }
  buildKatyn(site)
  return foliage(sky,texture,plants)
}

// Curbside food carts. The counter side faces the promenade. The striped
// canopy and roof vent read from above even when the hatch is hidden.
function cart({batch,falloff},x,d,paint,stripe) {
  const {box,face} = batch
  const cream = 0xffebc4
  for (const side of [-1,1]) {
    box(dark,x+side*1.98,d,.02,.76,2.28,.74)
    box(0x777572,x+side*1.98,d-1.15,.19,.42,.07,.42,METAL)
  }
  box(paint,x,d,.48,4.92,2.16,2.38)
  box(0x38414b,x-3,d,.55,1.04,2,1.69)
  box(paint,x-3.15,d,.48,1.36,2.12,.86)
  box(cream,x-3,d,2.24,1.14,2.18,.11)
  box(coping,x,d,2.86,5.08,2.28,.18,METAL)
  box(0x7b8185,x-.7,d,3.04,1.28,.78,.23,METAL)
  box(0x45474b,x-.7,d,3.27,1,.44,.05)
  box(0x262932,x,d-1.11,1.37,3.9,.12,1.27)
  box(cream,x,d-1.38,1.26,4.19,.7,.11)
  for (const sign of [-1,1]) box(stripe,x+1.59*sign,d-1.26,1.37,.42,.18,.55)
  for (let i=0;i<12;i++) {
    const u = x-2.4+i*.4
    const color = i%2 ? stripe : cream
    face(color,0,[u,d+1.09,2.8],[u+.4,d+1.09,2.8],[u+.4,d+2.07,2.42],[u,d+2.07,2.42])
  }
  falloff(x,d,5.2,2.5,.78)
  falloff(x+1,d+1.04,4.4,2.15,.51)
  falloff(x,d+2,5.4,4,.69,1)
}

export function plazaStreets(site) {
  const {tree,planter,lamp,bench,falloff,fitting} = site
  for (const side of [-1,1]) {
    for (const d of [69,81,94,107,118]) {
      planter(side*34,d,5.6,6.4)
      tree(side*34,d,d===94 ? 3.18 : 2.52)
      bench(side*30.66,d,true)
    }
    for (const d of [75,88,101,113]) lamp(side*31.5,d)
    for (const d of [61,108]) {
      planter(side*19,d,5,5)
      tree(side*19,d,2.42)
    }
    // Short upright specimen trees leave a clear view of the food carts.
    planter(side*14,112,3.75,4)
    tree(side*14,112,1.7)
    // Slim steel bike hoops facing the cycleway.
    for (let i=0;i<6;i++) {
      const x = (10+i*1.12)*side
      for (const d of [120.1,121.6]) fitting(dark,x,d,0,.12,.12,1)
      fitting(0x72777b,x,120.85,1,.14,1.65,.12,METAL)
      falloff(x,120.85,.75,1.62,.45)
    }
    for (let i=0;i<6;i++) {
      const x = side*(6.9+i*1.87)
      fitting(0x777b7b,x,117.4,0,.33,.33,.88,METAL)
      fitting(coping,x,117.4,.88,.34,.34,.14)
      falloff(x,117.4,.48,.54,.45)
    }
    lamp(side*7.8,120.4)
    lamp(side*29.8,123.2)
  }
  cart(site,-22,119.7,0xc3412c,0xe35e2b)
  cart(site,23,119.7,0x1d6c74,0x148287)
}
