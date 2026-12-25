import * as THREE from 'three'

const { sin, cos, atan, PI } = Math
const { smoothstep } = THREE.MathUtils
const navy = 0x182b46, glass = 0x25445e, white = 0xf6f0dc, steel = 0x9eacbd, red = 0xdf4830
const amber = 0xffb453

// Longitudinal profiles in metres. The bow is +X. Separate, crowned deck
// and hull sections keep a readable silhouette looking down from floor 38.
function buildVessel(name, model, length, beam, wakeLength, uniforms) {
  const positions = [], colors = [], indices = [], effects = []
  const tint = new THREE.Color()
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
        const a = w * side, b = v * side
        face(color, [x,y,a*taper], [u,y,b*taper], [u,top,b], [x,top,a],
          (side > 0 ? 0.76 : 0.55) * (1 - Math.abs(v-w) / (u-x+Math.abs(v-w)) * 0.3))
      }
      face(cap, [x,top,-w], [u,top,-v], [u,top,v], [x,top,w])
    }
    for (const [x,w] of [stations[0], stations.at(-1)]) {
      face(color, [x,y,-w*taper], [x,y,w*taper], [x,y+height,w], [x,y+height,-w], 0.54)
    }
  }
  function block(color, x, y, z, dx, dy, dz, lit = 0) {
    const a = x - dx / 2, b = x + dx / 2, c = z - dz / 2, d = z + dz / 2, t = y + dy
    face(color, [a,t,c], [b,t,c], [b,t,d], [a,t,d], 1, lit)
    for (const k of [a,b]) face(color, [k,y,c], [k,t,c], [k,t,d], [k,y,d], 0.56, lit)
    for (const k of [c,d]) face(color, [a,y,k], [a,t,k], [b,t,k], [b,y,k], k === c ? 0.47 : 0.76, lit)
  }
  function cabin(x, y, length, width, height, count, roof = white) {
    const half = width / 2, back = x - length / 2, front = x + length / 2
    shell(white, [[back,half],[front-1,half],[front,half*0.72]], y, height, 1, roof)
    block(glass, front, y+height*0.37, 0, 0.13, height*0.48, width*0.65, 0.42)
    const spacing = (length - 1.4) / count
    for (const sign of [-1,1]) {
      const side = sign * (half + 0.05)
      for (let i = 0; i < count; i++) {
        const a = back + 0.18 + spacing*i, b = a + spacing*0.83
        const low = y + height*0.33, high = y + height*0.88
        face(glass, [a,low,side], [b,low,side], [b,high,side], [a,high,side], 1, i%4 === 1 ? 0.12 : 0.85)
      }
    }
  }
  function mast(x, y, w) {
    block(steel, x,y,0, 0.21,2.3,0.21)
    block(white, x,y+1.36,0, 0.38,0.29,1.8)
    block(white, x,y+2.25,0, 0.42,0.46,0.44, 1)
    for (const sign of [-1,1]) {
      block(sign < 0 ? 0xff2820 : 0x1bffae, x,y,sign*w, 0.5,0.38,0.36, 2)
    }
  }
  model({ block, shell, cabin, mast })

  // Foam strips lie on the river plane and widen away from the stern.
  // Vertex opacity and the moving broken crests keep them off the hull.
  const stern = -length / 2
  function ribbon(offset, spread, width, opacity, start, stop) {
    const edge = (s, side) => [
      stern - s * wakeLength, 0.16, offset + spread*s + side*width*(0.25 + s),
    ]
    const p = positions.length / 3
    face(0xc7f5ff, edge(start,-1),edge(start,1),edge(stop,1),edge(stop,-1),1,0,opacity,1)
    for (let i = 0; i < 4; i++) effects[(p + i)*3+2] = 1 + (i < 2 ? start : stop)
  }
  ribbon(0,0,beam*1.1,0.35,0,1)
  for (const side of [-1,1]) {
    ribbon(side*beam*0.32,side*wakeLength*0.21,0.95,0.72,0,1)
    ribbon(side*beam*0.27,side*wakeLength*0.11,0.66,0.48,0,0.78)
    face(0xd9f8fe, [length*0.47,0.2,0], [length*0.27,0.2,side*beam*0.55],
      [stern,0.2,side*beam*0.57], [stern,0.2,side*beam*0.38], 1,0,0.55,1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('effect', new THREE.Float32BufferAttribute(effects, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  const material = new THREE.ShaderMaterial({
    vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { ...uniforms, opacity: { value: 1 }, motion: { value: new THREE.Vector2() } },
    vertexShader: `
      attribute vec3 effect;
      varying vec4 paint;
      varying vec3 foam;
      uniform vec2 motion;
      uniform vec3 lighting;
      uniform float night, opacity;
      void main() {
        vec3 p = position;
        bool wake = effect.z > 0.;
        if (!wake) p.y += motion.x + motion.y*p.x;
        foam = vec3(position.xz, effect.z);
        vec3 base = color * lighting;
        if (effect.x > 0.) {
          vec3 lamp = effect.x > 1. ? color*2. : vec3(1.,.59,.2)*effect.x;
          base = mix(base,lamp,night);
        }
        paint = vec4(base, opacity*effect.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec4 paint;
      varying vec3 foam;
      uniform float time, night;
      void main() {
        gl_FragColor = paint;
        if (foam.z > .5) {
          float t = foam.z - 1.;
          float crest = sin(foam.x*1.1+time*4.+sin(foam.y*1.9)) * sin(foam.x*.46+foam.y*2.+time*2.);
          gl_FragColor.a *= (1.-t) * (.78+.58*crest);
          // Warm cabin light breaks on the bubbles near the transom.
          // Stay inside the existing wake so trails turn and fade with it.
          float trail = night * (1.-smoothstep(0.,.63,t)) * smoothstep(-.52,.75,crest);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.,.47,.12), trail);
        }
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  return mesh
}

function ferry({ shell, cabin, block, mast }) {
  const shape = [[-17,3.8],[-14,4.75],[8,4.75],[14,3.5],[17,0.25]]
  shell(navy, shape, -0.6, 1.68, 0.78)
  shell(red, shape, 1.08, 0.66, 1, steel)
  cabin(-0.4, 1.75, 25, 8.1, 2.8, 13)
  cabin(3.6, 4.55, 13.6, 6.7, 2.65, 7)
  block(navy, 3.1,7.2,0, 14.1,0.25,7.25)
  block(white, 3.1,7.45,0, 14,0.22,7)
  for (const side of [-1,1]) {
    block(red, -5.6,4.55,side*2.37, 2.2,3.5,1.2)
    block(navy, -5.6,8.05,side*2.37, 2.25,0.63,1.25)
    block(white, -8.5,4.55,side*3.9, 9,0.85,0.21)
    for (let i=0; i<4; i++) block(amber, -11.9+i*1.35,4.55,side*2.25, 0.52,0.76,1.84)
  }
  block(steel, -0.7,7.68,0, 3.5,0.58,3.6)
  mast(5.2,7.68,3.4)
}

function launch({ shell, cabin, block, mast }) {
  const shape = [[-8.5,2.2],[-6,2.7],[2.6,2.7],[6.1,1.88],[8.5,0.15]]
  shell(0x20778c, shape, -0.5, 1.56, 0.76)
  shell(white, shape, 1.06, 0.65, 1, 0xe2bb8b)
  cabin(-0.3,1.71,8.7,4.65,2.17,3)
  block(glass,-0.8,3.9,0,4.3,0.09,3)
  block(white,-6.96,1.71,0,0.72,0.72,3.98)
  mast(-2.7,3.94,2.22)
}

function tug({ shell, cabin, block, mast }) {
  const shape = [[-11,3.65],[-8,4.4],[6,4.4],[10,3],[11,1.15]]
  shell(navy,shape,-0.56,2.82,0.86)
  shell(0x292433,shape,2.26,0.46,1,steel)
  block(red,0.7,2.72,0,10.5,3.3,6.8)
  cabin(2.65,6.02,6.2,6.1,2.35,3,amber)
  for (const side of [-1,1]) {
    block(navy,-3.68,6.02,side*2.37,1.46,2.82,1.34)
    block(amber,-3.68,7.38,side*2.37,1.53,0.96,1.4)
    for (let i=0; i<6; i++) block(0x282733, -7.6+i*2.88,1.21,side*4.34, 1.6,1.72,0.63)
  }
  block(amber,-7,2.72,0,1.72,1.32,4)
  mast(2.25,8.37,3.03)
}

export function createBoatTraffic(scene, riverY) {
  const uniforms = {
    time: { value: 0 }, night: { value: 0 }, lighting: { value: new THREE.Vector3() },
  }
  const lanes = []
  // Straight reaches at different headings outside the two piers. Routes
  // wrap beyond the visible central bay, with haze fading their far ends.
  function route(name, model, length, beam, wake, depth, slope, speed, start) {
    const hull = buildVessel(name, model, length, beam, wake, uniforms)
    const range = Math.min(765, depth * 2.55)
    hull.rotation.y = (speed < 0 ? PI : 0) - atan(slope)
    scene.add(hull)
    lanes.push({ hull, start, speed, depth, slope, range })
  }
  route('Commuter ferry', ferry, 34,9.5,68, 186,0.075,7.4,-58)
  route('Harbor launch', launch, 17,5.4,51, 302,-0.074,-10.3,131)
  route('Harbor tug', tug, 22,8.8,29, 415,0.041,3.2,-185)
  route('Upriver ferry', ferry, 34,9.5,72, 566,0.095,-8.3,56)

  return function update(time, { night, dusk, fog, clouds, windSpeed = 0 }) {
    uniforms.time.value = time
    uniforms.night.value = night + 0.45*dusk
    const light = 1 - night*0.79 - dusk*0.12 - clouds*0.11
    uniforms.lighting.value.set(light, light - dusk*0.21, light - dusk*0.34 + night*0.18)
    const waves = 0.1 + 0.012*Math.min(12,windSpeed)
    for (const { hull, start, speed, depth, slope, range } of lanes) {
      const x = THREE.MathUtils.euclideanModulo(start + time*speed + range, 2*range) - range
      const z = -depth + slope*x
      const fade = 1 - smoothstep(Math.abs(x)/range,0.74,0.98)
      const opacity = fade * (1 - fog*smoothstep(Math.hypot(x,z),75,530))
      hull.visible = opacity > 0.01
      if (!hull.visible) continue
      hull.position.set(x,riverY,z)
      hull.material.uniforms.opacity.value = opacity
      const phase = time*1.41 + depth
      hull.material.uniforms.motion.value.set(waves*sin(phase),0.009*cos(phase*0.77))
    }
  }
}
