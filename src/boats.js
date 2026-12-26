import * as THREE from 'three'
import { ferrySchedule, ferryPose, jerseyBerth } from './sky/ferrySchedule.js'

const { sin, cos, atan, PI } = Math
const { smoothstep } = THREE.MathUtils
const navy = 0x192635, glass = 0x233848, white = 0xf2f2ec, steel = 0x8796a0, red = 0xc24f35
const amber = 0xe9a34e

// Longitudinal profiles in metres. The bow is +X. Separate, crowned deck
// and hull sections keep a readable silhouette looking down from floor 38.
function buildVessel(name, model, length, beam, wakeLength, speed, uniforms, shuttle = false) {
  const positions = [], colors = [], effects = []
  // All ranges begin at index zero. Features smaller than a pixel drop
  // out without swapping buffers, breaking the silhouette or losing lights.
  const levels = [[],[],[]]
  let indices = levels[0]
  function detail(level, draw) {
    indices = levels[level]
    draw()
    indices = levels[0]
  }
  const tint = new THREE.Color()
  // The sign of the local view's Z component is constant even at the ends
  // of the lanes. The opposite faces of straight sides stay out of sight.
  // The shuttle turns across the channel and needs both faces.
  const nearSide = Math.sign(speed)
  const sides = shuttle ? [1,-1] : [nearSide]
  function face(color, a, b, c, d, shade = 1, light = 0, alpha = 1, trail = 0) {
    const base = positions.length / 3
    tint.set(color).multiplyScalar(shade)
    for (const pt of [a, b, c, d]) {
      positions.push(...pt)
      tint.toArray(colors, colors.length)
      effects.push(light, alpha, trail)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  // A section is [longitudinal position, half beam]. The chine slopes
  // into the water. Several courses can share a profile for deck stripes.
  function shell(color, stations, y, height, taper = 1, cap = color) {
    for (let i = 1; i < stations.length; i++) {
      const [x, w] = stations[i - 1], [u, v] = stations[i]
      const top = y + height
      for (const side of [-1, 1]) {
        if (!shuttle && side !== nearSide && w === v) continue
        const a = w * side, b = v * side
        face(color, [x,y,a*taper], [u,y,b*taper], [u,top,b], [x,top,a],
          (side > 0 ? 0.76 : 0.55) * (1 - Math.abs(v-w) / (u-x+Math.abs(v-w)) * 0.3))
      }
      // Only the uppermost course of each matching profile has a top.
      if (cap !== null) face(cap, [x,top,-w], [u,top,-v], [u,top,v], [x,top,w])
    }
    for (const [x,w] of [stations[0], stations.at(-1)]) {
      face(color, [x,y,-w*taper], [x,y,w*taper], [x,y+height,w], [x,y+height,-w], 0.54)
    }
  }
  function block(color, x, y, z, dx, dy, dz, lit = 0) {
    const a = x - dx / 2, b = x + dx / 2, c = z - dz / 2, d = z + dz / 2, t = y + dy
    face(color, [a,t,c], [b,t,c], [b,t,d], [a,t,d], 1, lit)
    for (const k of [a,b]) face(color, [k,y,c], [k,t,c], [k,t,d], [k,y,d], 0.56, lit)
    for (const side of sides) {
      const k = side > 0 ? d : c
      face(color, [a,y,k], [a,t,k], [b,t,k], [b,y,k], 0.73, lit)
    }
  }
  function cabin(x, y, length, width, height, count, roof = white) {
    const half = width / 2, back = x - length / 2, front = x + length / 2
    shell(white, [[back,half],[front-1,half],[front,half*0.72]], y, height, 1, roof)
    block(glass, front, y+height*0.37, 0, 0.13, height*0.48, width*0.65, 0.42)
    const spacing = (length - 1.4) / count
    for (const sign of sides) {
      const side = sign * (half + 0.05)
      const low = y + height*0.31, high = y + height*0.87
      for (let i = 0; i < count; i++) {
        const a = back + 0.18 + spacing*i, b = a + spacing*0.9
        const pane = (i*7+count)%5
        face(glass, [a,low,side], [b,low,side], [b,high,side], [a,high,side],
          .83 + pane*.17, pane === 0 ? .08 : .47 + pane*.13)
      }
      // A shaded sill and rain cap separate the decks at window scale.
      detail(1, () => {
        for (const level of [low-.13,high]) {
          face(navy, [back,level,side], [front-1,level,side], [front-1,level+.13,side], [back,level+.13,side])
        }
      })
    }
  }
  function mast(x, y, w) {
    block(steel, x,y,0, 0.21,2.3,0.21)
    detail(1, () => block(white, x,y+1.36,0, 0.38,0.29,1.8))
    block(white, x,y+2.25,0, 0.42,0.46,0.44, 1)
    for (const sign of [-1,1]) {
      block(sign < 0 ? 0xff2820 : 0x1bffae, x,y,sign*w, 0.5,0.38,0.36, 2)
    }
  }
  function rail(a, b, y, z) {
    for (const sign of sides) {
      const side = z*sign, railFace = side + .05*sign
      for (const h of [.42,.94]) {
        face(white, [a,y+h,railFace],[b,y+h,railFace],[b,y+h+.1,railFace],[a,y+h+.1,railFace])
      }
      for (const x of [a,(a+b)/2,b-.11]) {
        face(steel,[x,y,side],[x+.11,y,side],[x+.11,y+.94,side],[x,y+.94,side])
      }
    }
  }
  model({ block, shell, cabin, mast, rail, detail, shuttle })

  // Three small patches share the boat draw. The surface marker in effect.z
  // distinguishes reflected superstructure (-2), bow (-1), hull (0), and
  // the tapered wake (1 at the transom to 2 at the dissipating end).
  const stern = -length/2, radius = beam/2
  const patch = (x0, x1, y, z0, z1) => [[x0,y,z0], [x1,y,z0], [x1,y,z1], [x0,y,z1]]
  face(white, ...patch(stern*1.12,-stern*1.12,.08,0,radius), 1,0,.55,-2)
  if (wakeLength) {
    face(white, ...patch(stern,-stern+1.8,.15,-beam*.8,beam*.8), 1,0,.94,-1)
    const end = stern-wakeLength, spread = beam*.8 + .22*wakeLength
    face(white, [stern,.15,-beam*.8],[stern,.15,beam*.8],[end,.15,spread],[end,.15,-spread],1,0,.96,1)
    // Set the age marker only on the two farthest vertices of the wake.
    effects[effects.length - 4] = 2
    effects[effects.length - 1] = 2
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('effect', new THREE.Float32BufferAttribute(effects, 3))
  geometry.setIndex(levels.flat())
  geometry.userData.lod = [levels[0].length,levels[0].length+levels[1].length,geometry.index.count]
  geometry.computeBoundingSphere()
  const material = new THREE.ShaderMaterial({
    vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: {
      ...uniforms, time: { value: 0 }, opacity: { value: 1 }, motion: { value: new THREE.Vector2() },
      wash: { value: 1 }, occupied: { value: 0 },
      vessel: { value: new THREE.Vector3(length/2, radius, Math.abs(speed)) },
    },
    vertexShader: `
      attribute vec3 effect;
      varying vec4 paint;
      varying vec3 foam;
      varying vec2 flow;
      uniform vec2 motion;
      uniform vec3 lighting, vessel;
      uniform float night, opacity, time, wash, occupied, wakeSpan;
      void main() {
        vec3 p = position;
        if (effect.z == 0.) p.y += motion.x + motion.y*p.x;
        // Negative light IDs are riders on the aft observation deck.
        if (effect.x < -occupied) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        if (effect.z > .5) {
          // Compress only the trailing edge. Preserve the stern width as
          // the wake contracts on smaller budgets and at distant berths.
          p.x = mix(-vessel.x, p.x, wash*wakeSpan);
          p.z *= mix(.26,1.,wash)*mix(1.,wakeSpan,effect.z-1.);
        }
        if (effect.z < -1.5) {
          // Intersect the reflected cabin-to-eye line with the water plane
          // in the vessel's frame. This works from either side of the channel.
          vec3 eye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
          float height = position.z * 2.1;
          p.z = sign(eye.z) * vessel.y * .75;
          p.xz = mix(p.xz, eye.xz, height / (height + eye.y));
        }
        foam = vec3(effect.z < -1.5 ? position.xz : p.xz, effect.z);
        flow = vec2(p.x + time*max(.65,vessel.z), p.z-.32*time);
        vec3 base = color * lighting;
        if (effect.x > 0.) {
          vec3 lamp = effect.x > 1. ? color*2. : vec3(1.,.59,.2)*effect.x;
          base = mix(base,lamp,night);
        }
        paint = vec4(base, opacity*effect.y);
        if (effect.z > .5 || effect.z == -1.) {
          paint.a *= wash;
          if (wash == 0.) p = vec3(0.);
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec4 paint;
      varying vec3 foam;
      varying vec2 flow;
      uniform float night, roughness, tier;
      uniform vec3 vessel;
      uniform sampler2D noiseMap;
      void main() {
        gl_FragColor = paint;
        if (abs(foam.z) > .5) {
          // Reuse the river's filtered tile. Slipstream bubbles are carried
          // aft in local metres per second, independent of the frame rate.
          vec2 chop = texture2D(noiseMap,flow*vec2(.0028,.008)).rg - .5;
          vec2 local = foam.xy / vessel.xy;
          float jitter = chop.x * (.6 + roughness);
          if (foam.z > .5) {
            float age = foam.z - 1.;
            float aft = -vessel.x - foam.x;
            float width = vessel.y*1.18 + .18*aft;
            float side = abs(foam.y + jitter*2.15);
            float crest = 1.-smoothstep(.18,1.3+age,abs(side-width));
            if (tier < 1.5) {
              // One crest per side and a single streak of propeller wash.
              float plume = 1.-smoothstep(.16,1.,side/width);
              gl_FragColor.a *= (1.-age)*min(1.,(.92*crest+.65*plume)*(.84+chop.y));
              gl_FragColor.rgb = mix(paint.rgb,vec3(1.,.51,.16),night*.35*(1.-age));
            } else {
              // Two divergent feathered crests and turbulent propeller wash.
              float inner = 1.-smoothstep(.05,1.1+age,abs(side-width*.63));
              float wash = 1.-smoothstep(.18,.95,side/width);
              float bubble = .72 + .83*chop.y + .49*chop.x;
              // Twin prop wash converges into one dissipating foam trail.
              float prop = 1.-smoothstep(.05,.38+age,abs(side/width-.38));
              float foamLight = (.93*crest + .39*inner + wash*(.58-.34*age) + .58*prop*(1.-age))*bubble;
              gl_FragColor.a *= (1.-age)*min(1.,foamLight);
              float trail = night * (1.-smoothstep(.04,.63,age)) * (.54+chop.y);
              gl_FragColor.rgb = mix(paint.rgb,vec3(1.,.51,.16),trail);
            }
          } else if (foam.z > -1.5) {
            // Darken the contact line. The bright pressure wave wraps the
            // taper of the bow and flares out alongside the rubbing strake.
            float glint = smoothstep(.08,.45,chop.y) * (1.-.68*roughness);
            float rim = 1.2 - 1.14*smoothstep(.5,1.25,local.x);
            float d = abs(local.y) - rim + jitter*.43;
            float froth = 1.-smoothstep(.075,.29,abs(d));
            float shade = 1.-smoothstep(-.13,.1,d);
            float flash = froth*(.53+.44*smoothstep(.16,.91,local.x)+glint*.47);
            gl_FragColor.rgb = mix(vec3(.006,.015,.026),paint.rgb*(1.+glint),min(1.,flash));
            gl_FragColor.a *= max(shade*.67,flash)*clamp(.76+chop.y,0.,1.) *
                              (1.-smoothstep(vessel.x,vessel.x+1.65,foam.x));
          } else {
            // The reflection is vertically broken by ripples and fades out
            // before the edges. Warm lit deck windows survive after dark.
            float h = local.y + jitter*.72;
            float pane = smoothstep(.16,.48,h)*smoothstep(-.21,.39,chop.y);
            vec3 cabin = mix(paint.rgb,vec3(1.,.57,.2),night);
            gl_FragColor.rgb = mix(vec3(.012,.022,.031),cabin,pane);
            gl_FragColor.a *= (1.-smoothstep(.14,1.,local.y)) *
                              (1.-smoothstep(.49,1.06,abs(local.x)+.1*jitter));
          }
        }
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  return mesh
}

function ferry({ shell, cabin, block, mast, rail, detail, shuttle }) {
  const shape = [[-17,3.8],[-14,4.75],[8,4.75],[14,3.5],[17,0.25]]
  shell(navy, shape, -0.6, 1.68, 0.78, null)
  shell(red, shape, 1.08, 0.66, 1, steel)
  cabin(-0.4, 1.75, 25, 8.1, 2.8, 13)
  cabin(3.6, 4.55, 13.6, 6.7, 2.65, 7)
  block(navy, 3.1,7.2,0, 14.1,0.25,7.25)
  block(white, 3.1,7.45,0, 14,0.22,7)
  for (const side of [-1,1]) {
    block(red, -5.6,4.55,side*2.37, 2.2,3.5,1.2)
    block(navy, -5.6,8.05,side*2.37, 2.25,0.63,1.25)
    detail(1, () => {
      block(white, -8.5,4.55,side*3.9, 9,0.85,0.21)
      for (let i=0; i<4; i++) block(amber, -11.9+i*1.35,4.55,side*2.25, 0.52,0.76,1.84)
    })
  }
  detail(2, () => {
    if (!shuttle) rail(-16.6,-13.25,1.74,3.6)
    rail(12.25,14.3,1.74,3.1)
    block(steel, -0.7,7.68,0, 3.5,0.58,3.6)
    for (const z of [-.85,.85]) block(navy,-.7,8.26,z,2.7,.08,1.1)
  })
  // Six seated riders share the ferry draw, behind the wheelhouse.
  // They clear the seats in pairs before walking down to the transfer plate.
  if (shuttle) detail(2, () => {
    const coats = [0xe5a045,0x285573,0xc54739,0x3b6e62,0xeddfc4,0x243347]
    for (let i=0; i<6; i++) {
      const x = -11.9 + (i>>1)*1.35, z = i%2 ? 2.2 : -2.2
      const id = -1-i
      block(coats[i],x,5.31,z,.47,.59,.59,id)
      block(i%3 ? 0xf5be96 : 0xa86d4f,x+.04,5.9,z,.32,.23,.32,id)
      block(i===2 ? navy : 0x412e25,x,6.13,z,.37,.14,.36,id)
    }
  })
  mast(5.2,7.68,3.4)
}

function taxi({ shell, cabin, block, mast, rail, detail }) {
  const yellow = 0xffbe21
  const shape = [[-8.5,2.2],[-6,2.7],[2.6,2.7],[6.1,1.88],[8.5,0.15]]
  shell(navy, shape, -0.5, 1.11, 0.76, null)
  shell(yellow, shape, .61, 1.1, 1, yellow)
  cabin(-0.3,1.71,8.7,4.65,2.17,5,yellow)
  block(yellow,-.74,3.88,0,9.74,.18,4.98)
  detail(1, () => {
    block(glass,.28,4.06,0,3.1,.09,2.9)
    block(white,-6.96,1.71,0,.72,.72,3.98)
  })
  detail(2, () => {
    rail(-7.78,-4.73,1.71,2.14)
    for (let i=0;i<5;i++) block(navy,-5.3+i*1.6,1.1,-2.71,.73,.39,.06)
  })
  mast(-2.7,3.94,2.22)
}

function tug({ shell, cabin, block, mast, rail, detail }) {
  const shape = [[-11,3.65],[-8,4.4],[6,4.4],[10,3],[11,1.15]]
  shell(navy,shape,-0.56,2.82,0.86,null)
  shell(0x292433,shape,2.26,0.46,1,steel)
  block(red,0.7,2.72,0,10.5,3.3,6.8)
  cabin(2.65,6.02,6.2,6.1,2.35,3,amber)
  for (const side of [-1,1]) {
    block(navy,-3.68,6.02,side*2.37,1.46,2.82,1.34)
    block(amber,-3.68,7.38,side*2.37,1.53,0.96,1.4)
    detail(1, () => {
      for (let i=0; i<6; i++) block(0x282733, -7.6+i*2.88,1.21,side*4.34, 1.6,1.72,0.63)
    })
  }
  detail(2, () => {
    block(amber,-7,2.72,0,1.72,1.32,4)
    rail(5.95,9.5,2.72,3.3)
  })
  mast(2.25,8.37,3.03)
}

// Each boat shares a single geometry and its three contiguous index
// ranges. Keep full detail, including passengers, at the near berth.
const span = [.54, .76, .92, 1]
const wakeHz = [8,12,20,24]
export function createBoatTraffic(scene, riverY, noiseMap, mobile = false, landing = false) {
  const uniforms = {
    tier:{value:3}, wakeSpan:{value:1}, noiseMap, roughness: { value: 0 },
    night: { value: 0 }, lighting: { value: new THREE.Vector3() },
  }
  const near = [200,245,mobile ? 325 : 360,mobile ? 325 : 405]
  const far = [245,350,mobile ? 480 : 520,mobile ? 480 : 575]
  function detail(hull, distance, time, offset = 0) {
    const tier = uniforms.tier.value
    const level = distance > far[tier] ? 0 : distance > near[tier] ? 1 : 2
    const geometry = hull.geometry
    const count = geometry.userData.lod[level]
    if (geometry.drawRange.count !== count) geometry.setDrawRange(0,count)
    const hz = level===0 ? wakeHz[tier]*.5 : wakeHz[tier]
    hull.material.uniforms.time.value = level===2 && tier>=2 ? time : (Math.floor(time*hz+offset)-offset)/hz
  }
  const lanes = []
  // Leave space for the whole wake between the route and the 208m pier.
  // The far ends fade into haze before wrapping beyond the central bay.
  function route(name, model, length, beam, wake, depth, slope, speed, start) {
    const hull = buildVessel(name, model, length, beam, wake, speed, uniforms)
    // Phase-lock crossing traffic to the schedule, so a harmless near
    // miss cannot drift into a collision several trips later.
    const range = Math.abs(speed)*ferrySchedule.period*(model===tug ? 1 : .25)
    hull.rotation.y = (speed < 0 ? PI : 0) - atan(slope)
    scene.add(hull)
    // The lane heading is fixed. Include the full wake, pitching and
    // the virtual cabin below the water used by the reflection shader.
    const bounds = new THREE.Box3().setFromObject(hull).expandByScalar(1)
    bounds.min.y -= beam*1.05
    lanes.push({ hull, start, speed, depth, slope, range, bounds, offset: lanes.length*.25 })
  }
  route('Commuter ferry', ferry, 34,9.5,86, 270,0.04,7.4,-41)
  route('Hudson water taxi', taxi, 17,5.4,64, 374,-0.04,-10.3,123)
  route('Harbor tug', tug, 22,8.8,34, 468,0.036,3.2,-149)
  route('Upriver ferry', ferry, 34,9.5,94, 615,0.073,-8.3,174)

  const shuttle = landing && buildVessel('Exchange Place ferry',ferry,34,9.5,82,11,uniforms,true)
  const pose = {}
  if (shuttle) scene.add(shuttle)
  function runShuttle(time, fog, waves) {
    const { x, depth, heading, speed } = ferryPose(time,pose)
    shuttle.position.set(x,riverY,-depth)
    shuttle.rotation.y = heading
    const u = shuttle.material.uniforms
    const range = Math.hypot(x,depth)
    detail(shuttle,range,time)
    const underway = smoothstep(speed,1,5)
    const heave = jerseyBerth.tide*sin(time*.86)
    u.motion.value.set(heave + (waves*sin(time*1.41)-heave)*underway,underway*.009*cos(time))
    u.opacity.value = 1-fog*smoothstep(range,80,630)
    shuttle.visible = u.opacity.value > .01
    u.wash.value = smoothstep(speed,3.6,10.5)
    const stop = time%(ferrySchedule.period/2)
    u.occupied.value = stop < 4 ? 2*Math.max(0,Math.ceil((1.7-stop)/.72))
      : 2*THREE.MathUtils.clamp(1+Math.floor((stop-15.65)/1.06),0,3)
  }
  const footprint = new THREE.Box3()
  return function update(time, { night, dusk, fog, clouds, windSpeed = 0, rain = 0 }, covered) {
    const tier = scene.userData.tier ?? 3
    uniforms.tier.value = tier
    uniforms.wakeSpan.value = span[tier]
    uniforms.roughness.value = Math.min(1, windSpeed*.075 + rain*.55)
    uniforms.night.value = night + 0.45*dusk
    const light = (1 - night*0.88 - dusk*0.12) * (1 - clouds*0.17)
    uniforms.lighting.value.set(light, light - dusk*0.21 + night*.04, light - dusk*0.34 + night*0.12)
    const waves = 0.1 + 0.012*Math.min(12,windSpeed)
    if (shuttle) runShuttle(time,fog,waves)
    for (const { hull, start, speed, depth, slope, range, bounds, offset } of lanes) {
      const x = THREE.MathUtils.euclideanModulo(start + time*speed + range, 2*range) - range
      const z = -depth + slope*x
      hull.position.set(x,riverY,z)
      if (covered && covered(footprint.copy(bounds).translate(hull.position))) {
        hull.visible = false
        continue
      }
      const fade = 1 - smoothstep(Math.abs(x)/range,0.74,0.98)
      const distance = Math.hypot(x,z)
      const opacity = fade * (1 - fog*smoothstep(distance,75,530))
      hull.visible = opacity > 0.01
      if (!hull.visible) continue
      // Every hull and light tracks absolute time. Only subpixel foam
      // motion is sampled more slowly, with a separate phase per lane.
      const u = hull.material.uniforms
      detail(hull,distance,time,offset)
      u.opacity.value = opacity
      const phase = time*1.41 + depth
      u.motion.value.set(waves*sin(phase),0.009*cos(phase*0.77))
    }
  }
}
