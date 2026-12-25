import { drawTransitSigns } from './transitSigns.js'
import { surfaceMaps } from '../surfaceMaps.js'
import * as THREE from 'three'
import { stationCrowd, stationRoles } from './promenadeCrowd.js'

// Site metres, facing the river. The last tread clears the Hudson plane
// below the ground slab. Share the geometry's exact run with the foot shader.
const stairs = [104, .38, .165, 11]
const entrances = [-53,53]
const shelters = [-72,94]
const steel = 0x485664, aluminum = 0xb9c6c7, glass = 0x759ba6, granite = 0xabaeac
const light = 6, glazing = 7, roof = 9, paver = 1
const clear = 0xb6e3f0, ochre = 0xe3b25e

// An atlas keeps the sign faces legible under magnification. The same
// transparent draw carries the canopy glazing above the open steps.
function lettering() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  drawTransitSigns(canvas)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function panels(sky) {
  const positions = [], uv = [], indices = []
  function panel(row,...points) {
    const i = positions.length / 3
    for (const [x,d,y] of points) positions.push(x,y,-d)
    const b = 1-(row+0.99)/4, t = 1-(row+.01)/4
    uv.push(.004,b,.996,b,.996,t,.004,t)
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  function finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    geo.setIndex(indices)
    const mat = new THREE.ShaderMaterial({
      uniforms:{ ...sky, signs:{ value:surfaceMaps('transit',()=>({map:lettering()})).map } },
      transparent:true, side:THREE.DoubleSide, forceSinglePass:true, depthWrite:false,
      vertexShader:`
        varying vec2 st;
        varying float distanceToEye;
        void main() {
          st = uv;
          vec4 p = modelViewMatrix*vec4(position,1.);
          distanceToEye = length(p.xyz);
          gl_Position = projectionMatrix*p;
        }
      `,
      fragmentShader:`
        uniform sampler2D signs;
        uniform vec3 phase, mist;
        uniform float fog, gloom;
        varying vec2 st;
        varying float distanceToEye;
        void main() {
          vec4 color;
          if (st.y < 0.) {
            float sheen = smoothstep(.25,.8,st.x);
            vec3 glass = vec3(.22,.49,.61)*(.18+phase.x+.46*phase.y);
            color = vec4(glass + .17*sheen,.24+.13*sheen);
          } else color = texture2D(signs,st);
          color.rgb = mix(color.rgb,mist*mist,(.02+.04*gloom+.57*fog)*smoothstep(90.,300.,distanceToEye));
          gl_FragColor = color;
          #include <colorspace_fragment>
        }
      `,
    })
    const mesh = new THREE.Mesh(geo,mat)
    mesh.name = 'PATH and Hudson-Bergen Light Rail signs and glazing'
    mesh.renderOrder = 2
    return mesh
  }
  return {panel,finish}
}

function headhouse({batch:{top,face,wall,box},falloff,lamps,mobile},panel,x) {
  const [start,run,rise,count] = stairs
  const end = start+run*count, floor = -rise*count
  const a = x-5, b = x+5
  // A real cutout with risers, a lower landing and two flanking escalators.
  for (let i=0; i<count; i++) {
    const d = start+i*run, y = -rise*(i+1)
    top(i%2 ? 0x969a9c : 0xb2b5b3,0,a,b,d,d+run,y)
    wall(steel,0,a,d,b,d,y,y+rise)
  }
  top(0x384149,0,a,b,end,110,floor)
  wall(0x1e2933,0,a,110,b,110,floor,1.7)
  wall(0x8baeb6,glazing,a,110,b,110,1.7,4.25)
  for (const u of [a,b]) wall(steel,0,u,start,u,110,floor,.12)
  for (const dx of [-5,-3,0,3,5]) {
    const u = x+dx
    const slope = (at,low,high) => face(steel,0,[at,start,low],[at,end,low+floor],
      [at,end,high+floor],[at,start,high])
    slope(u,dx===0 ? .86 : 0,1.01)
    face(aluminum,0,[u-.09,start,1.01],[u+.09,start,1.01],[u+.09,end,1.01+floor],[u-.09,end,1.01+floor])
    for (const k of [0,.5,1]) box(aluminum,u,start+(end-start)*k,floor*k,.095,.095,1)
  }
  for (const side of [-1,1]) {
    const u = x+side*5.25
    wall(glass,glazing,u,105,u,110.3,0,4.2)
    box(granite,u,107,0,.5,6.5,.42)
    for (const d of [104.15,107,110.18]) box(steel,u,d,.42,.23,.23,3.85)
    box(aluminum,u,103.6,0,.52,.54,1)
    box(0xc0fac7,u,103.6,1,.55,.57,.13,light)
    falloff(u,104,2,3,.56)
  }
  // Cantilevered glazed canopy. Leave its front clear for a view of
  // descending passengers; narrow ribbed metal covers the lower landing.
  panel(4,[a-.68,103,3.65],[b+.68,103,3.65],[b+.68,107,4.24],[a-.68,107,4.24])
  for (let j=0;j<=6;j++) {
    const u = a-.68+j*11.36/6
    face(aluminum,0,[u-.065,103,3.65],[u+.065,103,3.65],[u+.065,107,4.24],[u-.065,107,4.24])
  }
  box(steel,x,103,3.5,11.52,.14,.2)
  box(0x334858,x,109,3.96,11.42,4,.28,roof)
  for (const u of [x-4.9,x+4.9]) box(aluminum,u,109,4.24,.26,4.4,.19)
  box(steel,x,107.45,4.24,9,.72,1.16)
  for (const u of [x-4.5,x+4.5]) {
    face(steel,0,[u,105.85,4.26],[u,107.1,4.24],[u,107.1,5.4])
  }
  panel(0,[x-4.5,105.84,4.26],[x+4.5,105.84,4.26],[x+4.5,107.08,5.4],[x-4.5,107.08,5.4])
  wall(clear,light,a,102.92,b,102.92,3.45,3.58)
  for (const u of [x-3.4,x+3.4]) {
    lamps.push([u,3.48,-102.92,0,3])
    falloff(u,103,5,5,.88,1)
  }
  for (const u of [x-4,x,x+4]) falloff(u,106,6,7,.71)
  // Free-standing fare machine and tall blue wayfinding blade.
  const k = x-Math.sign(x)*7.5
  box(0x17486a,k,104,0,1.35,.63,3.26)
  box(aluminum,k,103.60,0,1.2,.35,1.64)
  wall(0x17313e,0,k-.42,103.4,k+.42,103.4,.83,1.44)
  wall(clear,light,k-.28,103.39,k+.28,103.39,1.03,1.33)
  panel(3,[k-.68,103.6,2.69],[k+.68,103.6,2.69],[k+.68,103.64,3.19],[k-.68,103.64,3.19])
  falloff(k,104,1.35,1.22,.7)
  if (!mobile) for (const u of [x-4,x+4]) {
    top(ochre,0,u-.76,u+.76,103.2,103.55,.025)
  }
}

function elevator({batch:{box,wall},falloff},panel) {
  const x = 64
  box(granite,x,109,0,4.4,4.4,.36)
  box(glass,x,109,.36,4.1,4.1,6.15,glazing,false)
  for (const u of [x-2.08,x+2.08]) for (const d of [106.92,111.08]) box(aluminum,u,d,.36,.17,.17,6.15)
  for (const y of [2.83,4.46]) box(steel,x,109,y,4.24,4.24,.16,0,false)
  box(steel,x,109,6.51,4.65,4.65,.31,roof)
  box(0x86979d,x,109,6.82,2.48,2.25,.47)
  box(steel,x,106.79,0,2.9,.57,2.76)
  for (const side of [-1,1]) {
    wall(aluminum,0,x+side*.036,106.46,x+side*1.04,106.46,0,2.1)
  }
  panel(2,[x-1.44,106.4,2.15],[x+1.44,106.4,2.15],[x+1.44,106.46,2.74],[x-1.44,106.46,2.74])
  falloff(x,109,4.5,4.5,.7)
  falloff(x,106.4,3.2,3,.62,1)
}

function platform({batch:{box,top,wall},falloff,bench,mobile},panel,x) {
  for (const u of [x-4.4,x,x+4.4]) box(steel,u,109,0,.22,.22,3.18)
  wall(glass,glazing,x-4.4,111,x+4.4,111,.24,3.18)
  box(0x465967,x,109.65,3.18,10.41,3.45,.29,roof)
  box(steel,x,108,2.57,9.82,.27,.6)
  panel(1,[x-4.85,107.76,2.58],[x+4.85,107.76,2.58],[x+4.85,107.85,3.2],[x-4.85,107.85,3.2])
  for (const u of [x-2.1,x+2.1]) {
    bench(u,109.51)
    falloff(u,109,5.1,4.5,.5)
    falloff(u,108,3.2,4.2,.68,1)
  }
  // Flush striped crossing to the adjoining platform, with a tactile curb.
  const cross = x+Math.sign(x)*8.6
  top(ochre,0,cross-2.3,cross+2.3,106.84,107.26,.022)
  for (let j=0;j<7;j++) top(0xebe7da,0,cross-1.87,cross+1.87,99.56+j,100.08+j,.022)
  for (let i=0;i<(mobile ? 4 : 6);i++) {
    const u = x-3.8+i*1.01
    for (const d of [104.46,105.52]) box(steel,u,d,0,.106,.106,.77)
    box(steel,u,104.99,.77,.106,1.17,.11)
    falloff(u,105,.61,1.3,.44)
  }
}

function passengers(sky) {
  const { WALK, COMMUTE, SIT, WAIT } = stationRoles
  const people = []
  const coats = [0x324665,0x885347,0x1e2228,0x594154,0x446a68,0xc6a989,0x353a46,0x922e38]
  const hair = [0x211b19,0x5a4838,0x96785a]
  function person(role,x,d,dx,dd,offset=0,speed=0,descending=false,child=false) {
    const i = people.length
    people.push({
      path:[x,-d,dx,-dd], trip:[offset,speed,Number(descending)],
      style:[role,child ? .64 : .91+.052*(i%4),.34+.26*(i%3),i*2.1],
      jacket:new THREE.Color(child ? 0xf4b843 : coats[i%coats.length]).toArray(),
      hair:new THREE.Color(hair[i%hair.length]).toArray(),
    })
  }
  // Interleave the station sides and types of trip, so reducing the
  // instance count under load still leaves all four platforms occupied.
  for (let i=0;i<4;i++) for (const s of [-1,1]) {
    const x = s*53, stop = shelters[s===1 ? 1 : 0]
    const phase = ((i*3)%4 + .38 + .21*s + .12*Math.sin(i*1.31))/4
    const drift = .42*Math.sin(i*2.6+s)
    person(i%2===0 ? COMMUTE : WALK,x-1.41+drift,99.2,0,10.1,phase,.113,true)
    person(i===2 ? COMMUTE : WALK,x+1.37-drift,109.3,0,-10.1,(phase+.14)%1,.107,true)
    person(SIT,stop+(i%2 ? -2.1 : 2.1)+(i<2 ? .52 : -.52),109.56,0,1)
    person(i%2 ? COMMUTE : WALK,x+8*s,115.42,15*s,0,phase,.092)
    if (i%2===0) person(WALK,x+8*s,116.27,15*s,0,phase,.092,false,true)
    person(WALK,stop+5.7,101.26,-11.4,0,(phase+.1)%1,.117)
    person(WAIT,stop-3.4+i*2.23,107.11,.3,-1)
    const escalator = i%2 ? -4 : 4
    person(i<2 ? COMMUTE : WALK,x+escalator,i%2 ? 109.3 : 99.2,0,i%2 ? -10.1 : 10.1,(phase+.43)%1,.089,true)
  }
  for (const s of [-1,1]) {
    person(WAIT,53*s-7.5*s,102.86,0,1)
    person(WAIT,64+.49*s,105.6,0,1)
    person(WAIT,53*s+7.5*s,106.9,s,1)
  }
  return stationCrowd(sky,stairs,people)
}

export function buildPathStation(site) {
  const {batch:{top},tree,lamp,planter,sky} = site
  const {panel,finish} = panels(sky)
  for (const x of entrances) {
    const a = x<0 ? -86 : 41, b = x<0 ? -41 : 109
    // Fill up to the edges of each well. Nothing bridges the stair opening.
    top(0xbebdb7,paver,a,b,99,103)
    top(0x94989a,paver,a,b,103,104)
    top(0xb3ada3,paver,a,x-5,104,110)
    top(0xb3ada3,paver,x+5,b,104,110)
    top(0xb3ada3,paver,a,b,110,114)
    top(0xc4c1b7,paver,a,b,114,118)
    headhouse(site,panel,x)
    lamp(x+7*Math.sign(x),112.5)
  }
  for (const x of shelters) platform(site,panel,x)
  for (const x of [-63.8,73,83]) {
    planter(x,110.5,4.6,4.6)
    tree(x,110.5,2.2)
  }
  elevator(site,panel)
  return [finish(),passengers(sky)]
}
