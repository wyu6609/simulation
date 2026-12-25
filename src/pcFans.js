import * as THREE from 'three'
import { reduceMotion } from './settings.js'

const tau = Math.PI * 2

// Sweep a squared light pipe around a circular intake. The outer rails,
// diffuser and inside of the duct share the desk's existing LED batch.
function shroud(b, mount, top) {
  const xyz = [], rgb = [], indices = []
  const corners = [0xff3f48, 0xff3876, 0xa142ff, 0x3965ff, 0x12bfff,
    0x5cfff4, 0x7754ff, 0xff326b, 0xff3f48].map(c => new THREE.Color(c))
  const count = 48
  for (let i = 0; i < count; i++) {
    const angle = tau * i / count
    const x = Math.cos(angle), y = Math.sin(angle)
    const sector = i / 6, start = Math.floor(sector)
    const light = corners[start].clone().lerp(corners[start + 1], sector - start)
    function vertex(radius, z, color, gain = 1) {
      xyz.push(x * radius, y * radius, z)
      rgb.push(color.r * gain, color.g * gain, color.b * gain)
    }
    // Intersection of this ray with a straight edge or its tangent fillet.
    function square(half, radius) {
      const a = Math.max(Math.abs(x), Math.abs(y)), b = Math.min(Math.abs(x), Math.abs(y))
      const offset = half - radius
      return half * b / a <= offset ? half / a :
        offset * (a + b) + Math.sqrt(radius * radius - offset * offset * (a - b) ** 2)
    }
    const edge = square(0.0599, 0.0075), rim = square(0.0581, 0.034)
    const body = new THREE.Color(0x1b1d25)
    const first = xyz.length / 3
    vertex(edge, -0.012, body, 0.26)
    vertex(edge, 0.009, body, 0.78)
    vertex(edge - 0.0012, 0.011, body, 1.6)
    vertex(rim + 0.0005, 0.011, light, 0.045)
    vertex(rim, 0.012, light, 1.1)
    vertex(rim - 0.0024, 0.012, light, 1.25)
    vertex(rim - 0.0031, 0.011, light, 0.08)
    vertex(0.054, 0.009, light, top ? 0.6 : 0.024)
    vertex(0.054, -0.01, body, 0.18)
    const next = i === count - 1 ? 0 : xyz.length / 3
    for (let j = 0; j < xyz.length / 3 - first - 1; j++) {
      const a = first + j, c = next + j
      indices.push(a, c, c + 1, a, c + 1, a + 1)
    }
  }
  const frame = new THREE.BufferGeometry()
  frame.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  frame.setIndex(indices)
  frame.computeVertexNormals()
  b.put(mount, frame, 0xffffff, 0, 0, 0, true)
  frame.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
}

// A twisted aerofoil with a swept leading edge, a bright bevel and a
// trailing edge that falls away toward the back of the bearing.
function rotor() {
  const xyz = [], sheen = [], indices = []
  for (let blade = 0; blade < 9; blade++) {
    for (let i = 0; i <= 5; i++) {
      const t = i / 5
      const sweep = 0.48 * t - 0.84 * t * t
      for (const [j, across] of [0, 0.1, 0.56, 1].entries()) {
        const radius = 0.014 + 0.039 * t - 0.0015 * t ** 4 * (2 * across - 1) ** 2
        const angle = blade * tau / 9 + sweep + (across - 0.5) * (0.54 + 0.12 * t)
        const depth = (0.47 - across) * (0.015 - 0.005 * t) + 0.002 * Math.sin(across * Math.PI)
        const k = xyz.length / 3
        xyz.push(radius * Math.cos(angle), radius * Math.sin(angle), depth)
        sheen.push([1.4, 1, 0.74, 0.31][j] * (0.76 + 0.24 * t))
        if (i && j) indices.push(k - 5, k - 1, k, k - 5, k, k - 4)
      }
    }
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  shape.setAttribute('sheen', new THREE.Float32BufferAttribute(sheen, 1))
  shape.setIndex(indices)
  return shape
}

export function addCoolingFans(b, pc) {
  const mounts = [
    ...[-0.127, -0.005, 0.117].map(x => [x, 0.42, 0.042, 'top']),
    [0.14, 0.182, -0.06, 'side'], [0.14, 0.328, -0.06, 'side'],
    [-0.198, 0.342, 0.042, 'rear'],
  ]
  // Only one scalar changes each frame. The color field stays anchored to
  // each frame as the blades turn through it, including at shallow angles.
  const angle = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { angle }, side: THREE.DoubleSide,
    vertexShader: `
      uniform float angle;
      attribute float sheen;
      attribute vec2 motor;
      varying vec3 paint;
      void main() {
        float a = motor.x + angle;
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
        vec2 dir = normalize(p);
        vec3 blue = mix(vec3(.05,.95,1.), vec3(.12,.16,1.), .5+.5*dir.y);
        vec3 red = mix(vec3(1.,.10,.06), vec3(1.,.04,.53), .5+.5*dir.y);
        vec3 hue = mix(blue, red, smoothstep(-.67,.67,dir.x));
        vec3 dark = vec3(.011,.013,.019) + hue * .008;
        paint = mix(dark, hue*1.3 + .095, motor.y) * sheen;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p,position.z,1.);
      }
    `,
    fragmentShader: `
      varying vec3 paint;
      void main() {
        gl_FragColor = vec4(paint,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const fans = new THREE.InstancedMesh(rotor(), material, mounts.length)
  fans.name = 'PC fans'
  const motors = new Float32Array(2 * mounts.length)
  for (const [i, [x, y, z, side]] of mounts.entries()) {
    const top = side === 'top'
    const mount = b.group(x, y, z, side === 'rear' ? Math.PI / 2 : 0, pc)
    if (top) mount.rotation.x = Math.PI / 2
    if (side === 'side') mount.scale.set(1.125, 1.125, 1)
    mount.updateMatrix()
    fans.setMatrixAt(i, mount.matrix)
    motors.set([i * 1.26, top ? 1 : 0], 2 * i)
    shroud(b, mount, top)
    b.box(mount, 0, 0, -0.011, 0.117, 0.117, 0.002, top ? 0x41266e : 0x070811)
    const disk = (x, y, z, r, h, color, steps = 24) =>
      b.cyl(mount, x, y, z, r, r, h, color, steps).rotation.x = Math.PI / 2
    disk(0, 0, 0, 0.017, 0.018, 0x11121a)
    disk(0, 0, 0.009, 0.0157, 0.0016, top ? 0x24232a : 0x666975)
    disk(0, 0, 0.0102, 0.0143, 0.001, top ? 0x10111a : 0x393b44)
    for (const sx of [-0.052, 0.052]) {
      for (const sy of [-0.052, 0.052]) disk(sx, sy, 0.011, 0.0031, 0.0017, 0x07080d, 8)
    }
  }
  fans.geometry.setAttribute('motor', new THREE.InstancedBufferAttribute(motors, 2))
  pc.add(fans)
  return time => {
    if (!reduceMotion) angle.value = (time * 2.3) % tau
  }
}
