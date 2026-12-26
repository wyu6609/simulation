import { mobileLighting } from './mobileRoom.js'
import { registerTextures } from './disposeRooms.js'
import * as THREE from 'three'
import { fridge } from './refrigerator.js'
import { hammocks } from './hammocks.js'
import { islandSeat } from './island.js'

// One 160 KiB linear lightmap, independent of the screen size. The top
// 64x56 block holds a separate transport weight for each light source.
// The remaining rows are higher-resolution contact maps, one per channel.
const width = 256, height = 160, cols = 64, rows = 56
const scale = cols/14

// Diffuse transport on the actual room plan. Each open cell exchanges
// energy with its four neighbours. Wall cells block propagation, including
// across the bedroom partition, but light can turn through an open doorway.
function transport(data, { walls, mounts }) {
  const seed = new Float32Array(cols*rows*4)
  const open = []
  for (let j=1; j<rows-1; j++) {
    const z = (j+.5)/scale-.5
    for (let i=1; i<cols-1; i++) {
      const x = (i+.5)/scale-4
      const blocked = walls.some(w =>
        Math.abs(x-w.x)<w.w/2+.5/scale && Math.abs(z-w.z)<w.d/2+.5/scale)
      if (blocked || z<0) continue
      const at = (j*cols+i)*4
      open.push(at)
      const dx = Math.max(0,Math.abs(x)-.80)
      seed[at] = 12*Math.max(0,1-z/2.65)**2
      seed[at+1] = 6*Math.max(0,1-(dx*dx+(z-5.8)**2)/3.1)**2
      seed[at+2] = 14*Math.max(0,1-((x+3.111)**2+(z-4.91)**2)/2.2)**2
      for (const [u,v] of mounts)
        seed[at+3] += 6*Math.max(0,1-((x-u)**2+(z-v)**2)/.54)**2
    }
  }
  let read = seed.slice(), write = new Float32Array(seed.length)
  for (let pass=0;pass<48;pass++) {
    for (const start of open) {
      for (let i=start;i<start+4;i++) {
        write[i] = seed[i]+.244*(read[i-4]+read[i+4]+read[i-cols*4]+read[i+cols*4])
      }
    }
    const swap = read
    read = write
    write = swap
  }
  for (const at of open) {
    const offset = at + Math.floor(at/(4*cols))*(width-cols)*4
    for (let c=0;c<4;c++) data[offset+c] = Math.min(255,Math.round(read[at+c]))
  }
}

export function bakeBounce(plan) {
  const data = new Uint8Array(width*height*4)
  transport(data,plan)
  // R maps the floor and A the refrigerator footprint, x/z in metres.
  // G/B each map a cabinet elevation, x/y in metres. Filter the contact
  // bands around the real reveals, not across the faces of handles.
  function contact(channel,x,y,w,h,fade,amount) {
    const sx = width/7.2, sy = (height-rows)/(channel%3 ? 2.9 : 4)
    const u = (x+3.6)*sx, v = (y-(channel%3 ? 0 : 3.8))*sy
    const halfW = w*.5*sx, halfH = h*.5*sy
    const x0 = Math.max(0,Math.floor(u-halfW-fade*sx)), x1 = Math.min(width,u+halfW+fade*sx)
    const y0 = Math.max(0,Math.floor(v-halfH-fade*sy)), y1 = Math.min(height-rows,v+halfH+fade*sy)
    for (let j=y0;j<y1;j++) {
      const dy = Math.max(0,Math.abs(j+.5-v)-halfH)/(fade*sy)
      for (let i=x0;i<x1;i++) {
        const dx = Math.max(0,Math.abs(i+.5-u)-halfW)/(fade*sx)
        const k = ((rows+j)*width+i)*4+channel
        const a = Math.max(0,1-dx*dx-dy*dy)
        data[k] = Math.max(data[k],Math.round(255*amount*a*a))
      }
    }
  }
  for (const {x,z} of [islandSeat,{x:.806,z:4.579}]) {
    contact(0,x,z,.18,.18,.39,.24)
    for (const a of [-1,1]) for (const b of [-1,1])
      contact(0,x+.173*a,z+.165*b,.028,.028,.085,.52)
  }
  contact(0,0,5.32,2.49,.76,.41,.40)
  contact(0,0,7.31,6.7,.59,.26,.39)
  for (const c of [0,3]) contact(c,fridge.x,fridge.z+.4,fridge.width,.76,.23,.58)
  const bay = (5.674-1.026)/6
  for (const s of [-1,1]) {
    const start = .559+s*.513
    for (let i=0;i<=6;i++) {
      const x = start+s*i*bay/2
      contact(1,x,2.064,.003,.87,.037,.31)
      if (i%2===0) contact(1,x,.48,.003,.79,.036,.32)
    }
    contact(1,start+s*bay*1.5,.66,bay*3,.005,.035,.33)
    contact(1,start+s*bay*1.5,.87,bay*3,.015,.093,.22)
  }
  contact(1,.559,2.25,.005,.48,.038,.3)
  contact(1,fridge.x,2.3,.005,.4,.038,.3)
  for (let i=0;i<=5;i++) contact(2,(i-2.5)*.501,.48,.006,.78,.043,.32)
  contact(2,0,.875,2.61,.01,.111,.36)
  const map = new THREE.DataTexture(data,width,height)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const occlusion = {
  'Walnut floor': 'floorContact.r',
  Apartment: 'floorContact.a * (1. - smoothstep(2.01,2.30,p.y))',
  Kitchen: `
    doors.g * (1.-smoothstep(0.01,0.045,abs(p.z-(p.y<1. ? 6.953 : (p.x < -2.30 ? 6.845 : 7.143)))))`,
  Island: `
    doors.b * (1.-smoothstep(.01,.05,abs(p.z-5.744))) +
    .39 * smoothstep(.58,.865,p.y)*(1.-smoothstep(.865,.892,p.y))*(1.-smoothstep(4.96,5.12,p.z))`,
  'Granite counters': '.35 * (1.-smoothstep(.868,.88,p.y))',
  'Subway tile': '.22 * smoothstep(1.37,1.64,p.y)',
}

// Keep any existing microtexture and PBR hooks, but isolate this surface
// from the shared Lambert material on the rest of the apartment.
function attach(mesh, tag, prepare) {
  const original = mesh.material
  const material = original.clone()
  mesh.material = material
  material.customProgramCacheKey = () => original.customProgramCacheKey()+'-bounce-'+tag
  material.onBeforeCompile = (shader,renderer) => {
    original.onBeforeCompile(shader,renderer)
    prepare(shader)
  }
}

// The bedding is dished. Interpolate the weight over the actual fabric,
// then fade out its contact as soon as the cat lifts away from the sling.
function slingShadows(scene) {
  const beds = scene.getObjectByName('Desk hammocks')
  if (!beds) return
  const occupants = ['Ninja','Shadow'].map(name=>scene.getObjectByName(name))
  const position = beds.geometry.attributes.position
  const shade = new Uint8Array(position.count*2)
  const pressure = new THREE.Vector2()
  const at = new THREE.Vector3()
  for (const [index,bed] of hammocks.entries()) {
    const a = bed.yaw+Math.PI/2, c = Math.cos(a), s = Math.sin(a)
    for (let i=0;i<position.count;i++) {
      at.fromBufferAttribute(position,i).sub(bed)
      if (at.y<-.071 || at.y>.024) continue
      const r2 = ((c*at.x-s*at.z)/.27)**2 + ((s*at.x+c*at.z)/.17)**2
      shade[i*2+index] = 255*Math.max(0,1-r2)
    }
  }
  beds.geometry.setAttribute('slingShade',new THREE.Uint8BufferAttribute(shade,2,true))
  attach(beds,'sling',shader=>{
    shader.uniforms.pressure = { value: pressure }
    shader.vertexShader = 'attribute vec2 slingShade; uniform vec2 pressure;\n'+shader.vertexShader.replace(
      '#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= 1. - .36*dot(pressure,slingShade);')
  })
  return () => {
    for (let i=0;i<2;i++) {
      const cat = occupants[i]
      const d = cat ? cat.position.distanceToSquared(hammocks[i]) : 1
      pressure.setComponent(i,1-THREE.MathUtils.smoothstep(d,.0004,.026))
    }
  }
}

// Most floor and wall pixels lie outside the monitor and ceiling panel's
// radii. Skip attenuation and the entire BRDF where Three's falloff is zero.
// Keep the original loop, shadow/map logic and unbounded lights intact.
const roomLights = THREE.ShaderChunk.lights_fragment_begin.replace(
  /get(?:Point|Spot)LightInfo\( (pointLight|spotLight), geometryPosition, directLight \);[\s\S]*?RE_Direct\([^;]*\);/g,
  (body,light) => `{
    vec3 offset = ${light}.position - geometryPosition;
    if (${light}.distance <= 0.0 || dot(offset,offset) < ${light}.distance * ${light}.distance) {
      ${body}
    }
  }`,
)

export function installBounce(scene) {
  const structure = scene.getObjectByName('Apartment')
  const atlas = bakeBounce(structure.userData.plan)
  registerTextures(structure, atlas)
  const sunlight = new THREE.Color()
  const artificial = new THREE.Vector3()
  const slings = slingShadows(scene)
  for (const [name,ao] of Object.entries(occlusion)) {
    const mesh = scene.getObjectByName(name)
    if (!mesh) continue
    const ground = ao.includes('floorContact')
    const cabinet = ao.includes('doors')
    attach(mesh,name,shader=>{
      if (shader.defines?.MOBILE_ROOM) mobileLighting(shader,roomLights,ground)
      else shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',roomLights)
      shader.uniforms.bounceMap = { value: atlas }
      shader.uniforms.bounceSky = { value: sunlight }
      shader.uniforms.bouncePower = { value: artificial }
      shader.vertexShader = 'varying vec3 vBounce;\n'+shader.vertexShader.replace(
        '#include <project_vertex>','#include <project_vertex>\nvBounce = (modelMatrix * vec4(transformed,1.)).xyz;')
      shader.fragmentShader = `
        varying vec3 vBounce;
        uniform sampler2D bounceMap;
        uniform vec3 bounceSky, bouncePower;
      ` + shader.fragmentShader.replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        {
          vec3 p = vBounce;
          vec4 gi = texture2D(bounceMap,(p.xz+vec2(4.,.5))*vec2(${scale/width},${scale/height}));
          vec3 spill = gi.gba * bouncePower;
          vec3 fill = bounceSky*gi.r + vec3(1.,.8,.61)*spill.x + vec3(1.,.51,.21)*spill.y + vec3(1.,.74,.48)*spill.z;
          ${ground ? 'vec4 floorContact = texture2D(bounceMap,vec2(.5+p.x/7.2,.35+.65*clamp((p.z-3.8)/4.,.005,.995)));' : ''}
          ${cabinet ? 'vec4 doors = texture2D(bounceMap,vec2(.5+p.x/7.2,.35+.65*clamp(p.y/2.9,.005,.995)));' : ''}
          float occlusionWeight = ${ao};
          reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + diffuseColor.rgb*fill)*(1.-occlusionWeight);
          reflectedLight.directDiffuse *= 1.-.34*occlusionWeight;
        }
      `)
    })
  }
  const update = (sun,day,night,overcast,fixtures) => {
    sunlight.copy(sun).multiplyScalar((.17+.06*day-.15*night)*(1-.48*overcast))
    artificial.set(fixtures.isOn('kitchen') ? .11+.08*night : 0,
      fixtures.isOn('reading') ? .16+.05*night : 0,.23)
  }
  // Cat contact changes independently of weather and wall switches.
  update.contacts = slings
  return update
}
