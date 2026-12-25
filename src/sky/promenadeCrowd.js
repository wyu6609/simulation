import * as THREE from 'three'
import { pierTables } from './grundyPier.js'

const h = Math.PI / 2

// Separate loops for through traffic, joggers and the side walks. The fast
// lane turns outside the slower one so the tracks never cross at the ends.
function promenade(r, reach) {
  const d = 128.62
  return new THREE.Path()
    .moveTo(reach,d+r).lineTo(-reach,d+r)
    .absarc(-reach,d,r,h,3*h).lineTo(reach,d-r)
    .absarc(reach,d,r,-h,h)
}
function approach(x) {
  return new THREE.Path()
    .moveTo(x+1.6,61).lineTo(x+1.6,114)
    .absarc(x,114,1.6,0,2*h).lineTo(x-1.6,61)
    .absarc(x,61,1.6,2*h,4*h)
}

// A tangent fillet joins the circular promenade to the walk to the water.
// The innermost walkers clear all four corners of the monument steps.
function memorial() {
  const y = Math.sqrt(11*11-6*6), a = Math.atan2(y,6)
  return new THREE.Path()
    .moveTo(3,92+y).lineTo(3,120)
    .absarc(0,120,3,0,2*h).lineTo(-3,92+y)
    .absarc(-6,92+y,3,0,-a,true)
    .absarc(0,92,8,2*h-a,4*h+a)
    .absarc(6,92+y,3,a-2*h,-2*h,true)
}

// A continuous walk from the entry past the market, around the gazebo
// and back along the river railing. Both banks of the L stay occupied.
function boardwalk() {
  return new THREE.Path()
    .moveTo(8,136).lineTo(8,185)
    .absarc(12.5,185,4.5,2*h,h,true).lineTo(47,189.5)
    .absarc(47,194,4.5,-h,0).lineTo(51.5,199.25)
    .absarc(47,199.25,4.5,0,h).lineTo(5.5,203.75)
    .absarc(5.5,199.25,4.5,h,2*h).lineTo(1,136)
    .absarc(4.5,136,3.5,2*h,4*h)
}

// One row of positions and headings per lane. Interpolation takes place
// on the GPU, with no frame-by-frame allocation or buffer uploads.
function routes(paths) {
  const count = 1024, bytes = new Uint16Array(count*paths.length*4)
  const p = new THREE.Vector2(), dir = new THREE.Vector2()
  const half = THREE.DataUtils.toHalfFloat
  paths.forEach((path,row) => {
    for (let i = 0; i < count; i++) {
      const u = (i+.5)/count, k = 4*(row*count+i)
      path.getPoint(u,p)
      path.getTangent(u,dir)
      bytes[k] = half(p.x)
      // Center depths near zero for sub-foot precision in a half float.
      bytes[k+1] = half(128-p.y)
      bytes[k+2] = half(dir.x)
      bytes[k+3] = half(-dir.y)
    }
  })
  const map = new THREE.DataTexture(bytes,count,paths.length,THREE.RGBAFormat,THREE.HalfFloatType)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.wrapS = THREE.RepeatWrapping
  map.needsUpdate = true
  return map
}

const WALK = 0, JOG = 1, PRAM = 2, COMMUTE = 3, SIT = 4, WAIT = 5, BIKE = 6

// At this distance a person is about six pixels tall. Use articulated
// cards in world space so feet, bags and prams can pass behind railings.
// The soft footprint is on the ground plane even during the running stride.
function crowdMaterial(sky, lanes, stairs) {
  return new THREE.ShaderMaterial({
    uniforms: { ...sky, lanes: { value: lanes }, stairs: { value: stairs } },
    defines: stairs ? { STATION: 1 } : {},
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    toneMapped: false,
    vertexShader: `
      attribute vec4 path, style;
      attribute vec3 jacket, hair;
      #ifdef STATION
        attribute vec3 trip;
        uniform vec4 stairs;
        #ifdef FERRY_PERIOD
          uniform vec4 plate;
        #endif
        float tread(float z) {
          return -stairs.z * clamp(ceil((-z-stairs.x)/stairs.y),0.,stairs.w);
        }
      #else
        uniform sampler2D lanes;
      #endif
      uniform vec3 phase, mist;
      uniform float time, gloom, fog, rain;
      varying vec2 corner;
      varying vec4 shade;
      flat varying vec3 crown, pose;
      flat varying float part;
      vec2 bar(vec2 a, vec2 b, float width) {
        vec2 u = normalize(b-a);
        return mix(a,b,position.y) + vec2(-u.y,u.x)*width*position.x;
      }
      void main() {
        float role = style.x, scale = style.y;
        bool seated = role == 4., moving = role < 4.;
        bool jogging = role == 1., pram = role == 2.;
        vec4 route = path;
        bool cycling = role == 6.;
        #ifdef STATION
          float progress = fract(trip.x + trip.y*time);
          #ifdef FERRY_PERIOD
            // Timed crossings use trip.x as their departure time rather
            // than an endlessly looping phase. Cull inactive riders here.
            if (trip.z < -1.5) {
              progress = (mod(time,FERRY_PERIOD)-trip.x) * trip.y;
              if (progress <= 0. || progress >= 1.) {
                gl_Position = vec4(2.,2.,2.,1.);
                return;
              }
            }
          #endif
          if (moving) route.xy += progress * path.zw;
        #else
        if (moving) {
          route = texture2D(lanes, vec2(path.x+path.w*time,path.y));
          route.y -= 128.;
        }
        if (cycling) {
          // Separate opposing bike lanes along the waterfront. Fade the
          // return behind the outer buildings, clear of the visible plaza.
          route.x = path.z*(fract(path.x+time*path.w)*600.-300.);
          route.w = 0.;
        }
        #endif
        vec2 forward = normalize(route.zw);
        vec2 lateral = vec2(-forward.y,forward.x);
        vec2 center = route.xy;
        float beat = time * ((jogging ? 9.2 : 5.85) / scale) + style.w;
        float stepSize = moving ? (jogging ? .46 : .30) * sin(beat) : .035;
        float rise = moving ? (.015 + .045*float(jogging)) * cos(2.*beat) : 0.;
        #ifndef STATION
          if (moving) center += lateral*(path.z + .062*sin(beat*.16));
        #endif
        vec2 right = normalize(vec2(cameraPosition.z-center.y,center.x-cameraPosition.x));
        pose = vec3(dot(forward,right),stepSize,role);
        float crank = style.w + time*path.w*600.*1.34;
        float hip = cycling ? 1.02+.018*sin(2.*crank) : seated ? .47 : .83*scale+rise;
        float y = .022;
        vec3 tint = jacket;
        float alpha = 1.;
        part = position.z;
        corner = position.xy;
        float x = corner.x, t = corner.y;
        if (part == 0.) {
          center += cycling ? vec2(x*1.29,t-.5) : vec2(x*.68,(t-.5)*1.48)*scale;
          center += vec2(.11,-.1)*(1.-gloom);
          if (pram) center += forward*(.41+.62*x*pose.x);
          tint = vec3(.014,.017,.032);
          alpha = .59 - .2*gloom;
        } else if (cycling && part != 2.) {
          // In the plane of the frame, in metres from the bottom bracket.
          // The two opposed pedals drive the knees and ankles.
          vec2 bike, seat = vec2(-.13,hip), axle = vec2(0.,.42);
          vec2 stem = vec2(.48,1.14);
          if (abs(part) == 5.) {
            bike = vec2(sign(part)*.59+x*.39,.39+.39*(2.*t-1.));
            pose.y = style.w-time*path.w*600./.39;
            tint = vec3(.022,.025,.034);
          } else if (abs(part) == 1. || abs(part) == 7.) {
            vec2 foot = axle + .193*sign(part)*vec2(cos(crank),-sin(crank));
            vec2 leg = foot-seat;
            vec2 reach = normalize(vec2(-leg.y,leg.x));
            vec2 knee = .5*(seat+foot) + reach*sqrt(max(0.,.45*.45-.25*dot(leg,leg)));
            bike = abs(part)==1. ? bar(seat,knee,.091) : bar(knee,foot,.069);
            center += sign(part)*.128*lateral;
            tint = vec3(.032,.047,.06);
          } else if (part == 8.) {
            bike = bar(vec2(-.59,.39),seat,.062);
          } else if (part == 9.) {
            bike = bar(seat,stem,.065);
          } else if (part == 10.) {
            bike = bar(axle,stem,.061);
          } else if (part == 11.) {
            bike = bar(stem,vec2(.59,.39),.063);
          } else {
            bike = bar(stem,vec2(.12,hip+.39),.078);
          }
          center += forward*bike.x;
          y = bike.y;
        } else if (abs(part) == 1.) {
          float foot = stepSize*part;
          float stride = seated ? .55-.15*t : foot*scale*(1.-t);
          center += lateral*(part*.105*scale) + forward*stride + right*x*.115*scale;
          y += mix(max(0.,-foot)*(jogging ? .74 : .26),hip+.06,t);
          tint = vec3(.025,.036,.06) * (.43 + 2.*style.z);
        } else if (part == 2.) {
          y = hip + scale*(t*(cycling ? .84 : 1.08)-.085);
          if (cycling) center += forward*(.43*t-.13);
          if (seated) center += forward*.22*(1.-t);
          center += right*x*.48*scale + forward*t*(jogging ? .2 : .035);
          if (!moving && !cycling) center += lateral*(t*.045*sin(time*1.7 + style.w));
          tint *= .74+.36*t;
        } else {
          if (pram) {
            center += forward*.77 + right*(x-.33*pose.x)*.65;
            y += 1.05*t;
            tint = mix(vec3(.019),jacket*.8+.12,smoothstep(.28,.53,t));
          } else if (role == 3.) {
            center += lateral*.34 + right*x*.21 + forward*.45*stepSize;
            y = hip-.42+.35*t;
            tint = vec3(.091,.049,.028);
          } else if (role == 0. && scale > .8 && rain > .42*style.z) {
            // Reuse the accessory card for a canopy in wet weather.
            part = 4.;
            center += vec2(x,2.*t-1.)*.58;
            y = scale*1.83 + .14;
            tint = jacket*.82+vec3(.056,.061,.081);
            alpha = smoothstep(.42*style.z,.42*style.z+.15,rain);
          } else {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
          }
        }
        vec3 light = vec3(.89,.93,1.)*phase.x + vec3(.69,.39,.27)*phase.y
                   + vec3(.18,.16,.21)*phase.z;
        light *= 1.-.26*gloom;
        float air = (.018+.035*gloom+.57*fog)*smoothstep(45.,310.,length(center));
        #ifdef STATION
          // Each foot and the footprint follow the actual discrete treads.
          // Soften the start/end of each route beyond the busy forecourt.
          if (moving) alpha *= smoothstep(0.,.09,min(progress,1.-progress));
          if (trip.z < -.5) {
            // A ferry ramp pivots at shore. Follow its moving deck with
            // the same height, hinge and tide as the boarding canopy.
            float heave = stairs.z + stairs.w*sin(time*.86);
            y += heave*clamp((-center.y-stairs.x)/stairs.y,0.,1.);
            #ifdef FERRY_PERIOD
              if (trip.z < -1.5 && -center.y > plate.x) {
                float along = clamp((-center.y-plate.x)/(plate.y-plate.x),0.,1.);
                y += mix(plate.z,plate.w,along) - stairs.z;
              }
            #endif
          } else if (trip.z > .5) {
            if (part == 0.) center.y = route.y + (t-.5)*stairs.y;
            float base = tread(route.y);
            y += abs(part)==1. ? mix(tread(center.y),base,t) : part==0. ? tread(center.y) : base;
          }
        #else
          if (cycling) alpha *= 1.-smoothstep(282.,298.,abs(center.x));
        #endif
        shade = vec4(mix(tint*light,mist*mist,air),alpha);
        crown = mix(hair*light,mist*mist,air);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(center.x,y,center.y,1.);
      }
    `,
    fragmentShader: `
      varying vec2 corner;
      varying vec4 shade;
      flat varying vec3 crown, pose;
      flat varying float part;
      void main() {
        vec4 paint = shade;
        float edge = abs(corner.x);
        if (part == 0.) {
          vec2 p = vec2(corner.x, 2.*corner.y-1.);
          paint.a *= 1.-smoothstep(.05,1.,dot(p,p));
        } else {
          float t = corner.y;
          if (part == 2.) {
            // Sleeves swing opposite the feet. Parents reach for a handle.
            float arm = pose.z == 2. ? .75 : abs(pose.y);
            float reach = pose.z == 2. ? .5*pose.x : 0.;
            float swing = (1.-smoothstep(.05,.57,t));
            edge = abs(corner.x-reach*swing);
            float width = .54+.09*t+swing*arm*.63*abs(pose.x);
            width -= .23*smoothstep(.5,.72,t);
            // Darken under sleeves and separate the near hand on a pram.
            float sleeve = abs(corner.x-.22*pose.y*pose.x);
            if (t < .58) {
              paint.rgb *= 1.-.36*smoothstep(.29,.41,sleeve);
              if (pose.z == 2. && t < .14 && sleeve > .47) paint.rgb = crown+.11;
            }
            if (t > .68) {
              float scalp = 2.*(t-.84)/.34;
              width = .34*sqrt(max(.01,1.-scalp*scalp));
              paint.rgb = mix(crown,vec3(.38,.19,.093)*(.16+shade.r),step(t,.815));
            }
            edge /= width;
          } else if (abs(part) == 5.) {
            vec2 r = vec2(corner.x,2.*t-1.);
            edge = length(r);
            vec2 spokes = abs(vec2(dot(r,vec2(cos(pose.y),sin(pose.y))),
                                   dot(r,vec2(-sin(pose.y),cos(pose.y)))));
            paint.a *= max(smoothstep(.48,.75,edge),1.-smoothstep(.04,.18,min(spokes.x,spokes.y)));
          } else if (part == 4.) {
            vec2 p = abs(vec2(corner.x,2.*t-1.));
            edge = max(max(p.x,p.y),.707*(p.x+p.y));
            paint.rgb *= 1.24-.52*edge;
          } else if (part == 3. && pose.z == 2.) {
            float hood = max(0.,t-.55)*2.65;
            float u = corner.x-.33*pose.x;
            if (t < .21) {
              edge = length(vec2((abs(u)-.39)*5.8,(t-.11)*9.));
            } else {
              float handle = abs(u+pose.x*(.36+.48*t))/.105;
              edge = min(handle,length(vec2(u/.68,hood)));
              if (handle < 1. && abs(u)>.39) paint.rgb *= .19;
              else if (t < .58) paint.rgb *= .53;
              else paint.rgb *= .85+.44*smoothstep(.58,.91,t);
            }
          }
          paint.a *= 1.-smoothstep(.69,1.14,edge);
          paint.rgb *= 1.-.34*corner.x;
        }
        gl_FragColor = paint;
        #include <colorspace_fragment>
      }
    `,
  })
}

function pedestrians(people) {
  const geometry = new THREE.InstancedBufferGeometry()
  const vertices = [], indices = []
  // Seated diners and stationary groups never carry a moving accessory.
  const parts = people[0].style[0] === BIKE
    ? [0,-5,5,8,9,10,11,-7,7,-1,1,12,2] : [0,-1,1,2]
  if (people.some(p => p.style[0] < SIT)) parts.push(3)
  for (const part of parts) {
    const i = vertices.length / 3
    vertices.push(-1,0,part, 1,0,part, 1,1,part, -1,1,part)
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  for (const attr of ['path','style','jacket','hair']) {
    const data = new Float32Array(people.flatMap(p => p[attr]))
    geometry.setAttribute(attr,new THREE.InstancedBufferAttribute(data,people[0][attr].length))
  }
  geometry.instanceCount = people.length
  return geometry
}

export function createPromenadeCrowd(sky, river, buildings) {
  const crowd = new THREE.Group()
  crowd.name = 'Exchange Place pedestrians'
  const paths = [promenade(.74,197), promenade(1.64,213), memorial(), approach(-27), approach(27), boardwalk()]
  const material = crowdMaterial(sky,routes(paths))
  const coats = [0x263343,0x4c5862,0x967960,0x433747,0x26384c,0x181c25,
    0xdccab3,0xd94e39,0x249b94,0x373831,0x4174ac,0xe4e0d8,0xe6a126,0x2a4d56,
    0xcc5d85,0x944437,0x2370cd,0x665694,0xd8e2e2,0xf0d190,0xcc3036,0x1c203c]
  const hair = [0x231f1c,0x583e32,0x977353,0x46312a,0x25202b,0x856a58,0x171820]
  let seed = 9001
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296
  const pick = a => new THREE.Color(a[Math.floor(random()*a.length)]).toArray()
  const bright = [0xffba34,0xec4955,0x40bbbd,0x4e8adb,0xa464c2,0x86b538]
  function person(path,role,child=false) {
    const size = child ? .5+.23*random() : .9+.18*random()
    return { path, style:[role,size,random(),6.28*random()],
      jacket:pick(child ? bright : coats), hair:pick(role===BIKE ? bright : hair) }
  }
  function batch(name, people, x0, x1, d0, d1) {
    const geometry = pedestrians(people)
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0,0,-d1),new THREE.Vector3(x1,2.2,-d0))
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere())
    const mesh = new THREE.Mesh(geometry,material)
    mesh.position.y = river+2
    mesh.name = name
    mesh.boundingBox = geometry.boundingBox.clone().translate(mesh.position)
    crowd.add(mesh)
    buildings.push(mesh)
  }

  // Group members share phase and speed, including around the ends of
  // each lane. Vary the pace of their feet independently of travel speed.
  const walkers = [], plaza = [], pier = [], market = [], cyclists = []
  const speeds = [1.35,2.68,1.09,1.24,1.18,1.16]
  const gaps = [9.5,52,5.1,11,11,3.23]
  paths.forEach((lane,i) => {
    const length = lane.getLength(), row = (i+.5)/paths.length
    const group = i < 2 ? walkers : i === 5 ? pier : plaza
    for (let s=1.5; s<length-1.5;) {
      const role = i===1 ? JOG : random()<.14 ? PRAM : random()<.33 ? COMMUTE : WALK
      const family = i>=2 && random()<.32
      // Spread groups across the wide boardwalk while keeping families
      // together and the two narrow through lanes clear of the bike path.
      const drift = (i===5 ? .93 : i>=2 ? .24 : 0)*Math.sin(s*1.36)
      const track = offset => [s/length,row,offset+drift,speeds[i]/length]
      group.push(person(track(family ? -.43 : (random()-.5)*(i<2 ? .18 : .88)),role))
      if (family) group.push(person(track(.43),WALK,true))
      s += (i===1 ? 14 : 2.42) + random()**2*gaps[i]
    }
  })
  batch('Esplanade traffic',walkers,-217,217,125,132)
  batch('Pier stroll',pier,-1,54,130,206)

  // Equal progress per direction keeps a constant safe gap between riders.
  for (const sign of [-1,1]) {
    const d = sign>0 ? 125.3 : 126.28
    for (let i=0;i<17;i++) {
      const offset = (i+random()*.82)/17
      cyclists.push(person([offset,-d,sign,sign>0 ? 4.9/600 : 5.5/600],BIKE))
    }
  }
  batch('Hudson bikeway',cyclists,-302,302,124.6,127)

  function visitor(group,x,d,dx,dd,role=WAIT,child=false) {
    group.push(person([x,-d,dx,-dd],role,child))
  }
  // Occupied sections of the paired timber crescents face the statue.
  for (const side of [-1,1]) {
    const angles = side>0 ? [-.73,-.64,-.37,-.17,-.08,.29,.38,.71]
                          : [-.65,-.4,-.32,-.12,.09,.18,.54,.68]
    for (const a of angles) {
      const x = side*Math.cos(a), d = Math.sin(a)
      visitor(plaza,x*12.35,92+d*12.35,-x,-d,SIT)
    }
    for (const x of [19,25]) {
      for (let i=0;i<4;i++) visitor(plaza,(x+i*.96)*side,123+.57*Math.sin(x+i*side),.3*Math.sin(i),-1,WAIT,i===2)
    }
    for (const d of side>0 ? [104,110,119] : [102,113,121]) {
      const x = side*(5.75+.51*Math.cos(d))
      visitor(plaza,x,d,side,.1)
      visitor(plaza,x+side*1.25,d+.51*Math.sin(d),-side,.16,WAIT,d===110||d===113)
    }
  }
  for (const x of [-5.5,-4,1,2.1,5]) visitor(plaza,x,81.7+Math.abs(x)*.27,-x,10)
  for (const x of [-39,-36,-17,-12,-5,1,9,16,23,27,34,42,57,64,75,87,110]) {
    visitor(plaza,x,131.17,0,1)
    if (random()<.55) visitor(plaza,x+1,131.1,-.2,1)
  }
  batch('Exchange Place',plaza,-42,113,57,133)

  // Market diners sit on the same pair of chairs as the instanced tables.
  for (const [x,d] of pierTables) {
    for (const side of [-1,1]) {
      if (random()<.87) visitor(market,x,d+1.045*side,0,-side,SIT)
    }
    if (x===-4) {
      visitor(market,-1.62+.22*Math.sin(d),d-1.08,-1,.1)
      visitor(market,-1.55,d+1.02+Math.cos(d)*.45,-1,-.35,WAIT,random()<.38)
    }
  }
  for (const [x,d] of [[-6.8,135],[-1.67,135],[-1.35,136],[-1.4,141],[-6.8,153],[-1.4,187]]) {
    visitor(market,x,d,-1,.2)
  }
  for (const x of [-9.5,-4]) {
    for (const side of [-1,1]) {
      for (const dx of [-.64,.64]) visitor(market,x+dx,203.8+.84*side,0,-side,SIT)
    }
  }
  for (const x of [21,34]) {
    for (const s of [-.55,.55]) visitor(market,x+s,196,0,1,SIT)
  }
  for (const d of [135,140,144,147]) {
    visitor(market,-16,d,-1,0)
    visitor(market,-16,d+1,-1,-.25,WAIT,true)
  }
  for (const x of [-22,-21,-19,-18]) visitor(market,x,135,0,1,WAIT,x===-21 || x===-18)
  for (const d of [137,139,146,148,153,160,162,169,175,179,184]) visitor(market,11.47+.34*Math.sin(d),d,1,.1)
  for (const x of [-6,0,10,16,25,28,34,41,45]) {
    visitor(market,x,206.8,0,1)
    visitor(market,x+.95,206.9,-.22,1,WAIT,random()<.34)
  }
  // Small clusters use the sheltered centers between pavilion columns.
  for (const [x,d] of [[-8,166],[-5,169],[40,195],[43,199],[46,196],[27,196]]) {
    for (const side of [-1,1]) visitor(market,x+.72*side,d+.19*side,-side,-.22*side)
  }
  batch('Pier market and play area',market,-24,48,133,208)
  return crowd
}


// Share the promenade's poses, accessories, foot shadows and weather response.
// Short station trips interpolate their endpoints directly on the GPU.
export function stationCrowd(sky, stairs, passengers, bounds = null) {
  const geometry = pedestrians(passengers)
  geometry.setAttribute('trip',new THREE.InstancedBufferAttribute(
    new Float32Array(passengers.flatMap(p => p.trip)),3))
  geometry.boundingBox = bounds || new THREE.Box3(new THREE.Vector3(-86,-2,-118),new THREE.Vector3(109,2.3,-99))
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere())
  const mesh = new THREE.Mesh(geometry,crowdMaterial(sky,null,stairs))
  mesh.name = bounds ? 'Hudson ferry passengers' : 'PATH passengers'
  return mesh
}

export const stationRoles = { WALK, COMMUTE, SIT, WAIT }
