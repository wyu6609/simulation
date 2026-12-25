import * as THREE from 'three'
import { texture } from './displays.js'
import { addCoolingFans } from './pcFans.js'
import { addHardware } from './pcHardware.js'

const black = 0x111119, steel = 0x363842, graphite = 0x242530

// A single bent pane keeps the corner clear. The specular bands follow the
// reflected viewing ray, so the glass catches light as the player walks by.
// No second camera or full-frame refraction pass is needed.
function panoramicGlass(pc) {
  const points = [], normals = [], indices = []
  function column(x, z, nx, nz) {
    const i = points.length / 3
    for (const y of [0.057, 0.461]) {
      points.push(x, y, z)
      normals.push(nx, 0, nz)
    }
    if (i) indices.push(i - 2, i, i - 1, i - 1, i, i + 1)
  }
  column(-0.217, 0.145, 0, 1)
  for (let i = 0; i <= 8; i++) {
    const a = i * Math.PI / 16
    const x = Math.sin(a), z = Math.cos(a)
    column(0.215 + 0.01 * x, 0.135 + 0.01 * z, x, z)
  }
  column(0.225, -0.077, 1, 0)
  const pane = new THREE.BufferGeometry()
  pane.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  pane.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  pane.setIndex(indices)
  const glass = new THREE.Mesh(pane, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 viewRay, normalView;
      varying float height;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        viewRay = p.xyz;
        normalView = normalMatrix * normal;
        height = position.y;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec3 viewRay, normalView;
      varying float height;
      void main() {
        vec3 n = normalize(normalView), ray = normalize(viewRay);
        vec3 r = reflect(ray, n) * mat3(viewMatrix);
        float glancing = pow(1. - clamp(-dot(ray, n), 0., 1.), 3.);
        float u = r.x + .32 * r.z - .13 * r.y;
        float sheen = 1. - smoothstep(.015, .16, abs(u + .59));
        float line = 1. - smoothstep(.001, .014 + fwidth(u), abs(u + .42));
        float bevel = 1. - smoothstep(.0003, .0016, min(height - .057, .461 - height));
        float corner = 2. * abs(dot(n, vec3(viewMatrix[0].xyz)) * dot(n, vec3(viewMatrix[2].xyz)));
        float gleam = .28 * corner + (.32 * sheen + .46 * line) * (.65 + r.y * .35) + .5 * bevel;
        vec3 tint = mix(vec3(.003, .006, .014), vec3(.31, .44, .58), gleam + .48 * glancing);
        gl_FragColor = vec4(tint, .15 + .44 * glancing + .33 * gleam);
        #include <colorspace_fragment>
      }
    `,
  }))
  glass.name = 'Panoramic case glass'
  glass.renderOrder = 2
  pc.add(glass)
  return glass
}

// A vertex-coloured strip with a brighter core and soft edges. All strips
// share the same static draw as the fan frames and memory lighting.
function diffuser(b, pc, length, width, colors, x, y, z) {
  const geometry = new THREE.PlaneGeometry(width, length, 4, colors.length - 1)
  const strip = b.put(pc, geometry, 0xffffff, x, y, z, true)
  const gains = [0.06, 0.72, 1.25, 0.72, 0.06]
  colors.forEach((value, row) => {
    const c = new THREE.Color(value)
    gains.forEach((gain, i) => geometry.attributes.color.setXYZ(row * 5 + i, c.r * gain, c.g * gain, c.b * gain))
  })
  return strip
}

// Use a repeating perforation pattern instead of thousands of tiny cylinders.
function vents(pc) {
  const map = texture(64, 64, ctx => {
    ctx.fillStyle = '#1c1e26'
    ctx.fillRect(0, 0, 64, 64)
    for (const offset of [16, 48]) {
      for (const [dy, color] of [[2, '#525661'], [0, '#06070a']]) {
        ctx.beginPath()
        ctx.arc(offset, offset + dy, 14, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
      }
    }
  })
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  const material = new THREE.MeshLambertMaterial({ map })
  function grille(x, y, z, w, h, pitch, yaw) {
    const g = new THREE.PlaneGeometry(w, h)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.009, uv.getY(i) * h / 0.009)
    const mesh = new THREE.Mesh(g, material)
    mesh.position.set(x, y, z)
    mesh.rotation.set(pitch, yaw, 0)
    pc.add(mesh)
  }
  grille(-0.005, 0.4904, 0.037, 0.372, 0.158, -Math.PI / 2, 0)
  grille(-0.2126, 0.259, 0.034, 0.191, 0.381, 0, Math.PI / 2)
  grille(0, 0.0604, 0.035, 0.407, 0.178, -Math.PI / 2, 0)
}

// Local +Z faces the chair, +X faces into the room. Keep the glass just
// behind the front edge of the desk, clear of the right leg and its foot.
export function addGamingPC(b) {
  const pc = b.group(0.646, 0, 0.71, -Math.PI / 2)
  pc.name = 'PC chassis'
  const panel = (x, y, z, w, h, d, c = black, radius = 0) => b.box(pc, x, y, z, w, h, d, c, radius)
  const shadow = texture(128, 128, ctx => {
    const glow = ctx.createRadialGradient(64, 64, 16, 64, 64, 64)
    glow.addColorStop(0, '#090817ff')
    glow.addColorStop(0.5, '#100c23d8')
    glow.addColorStop(0.78, '#5327cc36')
    glow.addColorStop(1, '#242cff00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 128, 128)
  })
  b.label(pc, 0, 0.002, 0, 0.84, 0.58, shadow).rotation.x = -Math.PI / 2
  for (const x of [-0.191, 0.191]) {
    for (const z of [-0.114, 0.114]) {
      b.cyl(pc, x, 0.013, z, 0.024, 0.021, 0.022, graphite, 12)
      b.cyl(pc, x, 0.003, z, 0.021, 0.02, 0.006, 0x090911, 12)
    }
  }
  panel(0, 0.041, 0, 0.451, 0.038, 0.291, black, 0.005)
  panel(0, 0.475, 0, 0.451, 0.03, 0.291, black, 0.005)
  panel(-0.219, 0.259, 0, 0.012, 0.416, 0.29, black, 0.002)
  panel(-0.004, 0.259, -0.108, 0.426, 0.408, 0.074, 0x161720)
  // Radiator, end tank and fins.
  panel(0, 0.446, 0.042, 0.398, 0.028, 0.132, black, 0.003)
  panel(0.165, 0.447, 0.106, 0.053, 0.024, 0.012, graphite, 0.002)
  for (let i = 0; i < 53; i++) panel(-0.184 + i * 0.006, 0.446, 0.108, 0.002, 0.017, 0.002, steel)
  vents(pc)
  // Black anodised front spine. Raised power button, status light,
  // separate headset and microphone jacks, two USB-A ports and USB-C.
  panel(0.217, 0.256, -0.11, 0.021, 0.462, 0.071, 0x1d1e25, 0.006)
  const button = (y, radius, color, x = 0.228, lit = false) =>
    b.cyl(pc, x, y, -0.112, radius, radius, 0.002, color, 24, lit).rotation.z = Math.PI / 2
  button(0.393, 0.009, 0x40404a)
  button(0.393, 0.0073, 0x436eff, 0.229, true)
  button(0.393, 0.0061, black, 0.23)
  button(0.369, 0.0015, 0x87e8ff, 0.228, true)
  for (const y of [0.347, 0.331]) {
    button(y, 0.0038, 0x676574)
    button(y, 0.0028, 0x050507, 0.229)
  }
  for (const y of [0.308, 0.278, 0.252]) {
    const small = y < 0.27
    const h = small ? 0.01 : 0.015
    panel(0.228, y, -0.112, 0.002, h, small ? 0.004 : 0.007, 0x747480, 0.001)
    panel(0.229, y, -0.112, 0.001, h - 0.002, small ? 0.003 : 0.005, 0x050609)
    panel(0.23, y, small ? -0.112 : -0.113, 0.001, h - 0.005, 0.001, 0x586789)
  }
  const spectrum = [0xff1616, 0xff2355, 0x9529ff, 0x2846ff, 0x10ebb5, 0x6aff68, 0xff3823, 0xf72883, 0x473aff]
  diffuser(b, pc, 0.449, 0.009, spectrum, 0.2278, 0.257, -0.079).rotation.y = Math.PI / 2
  const edge = [...spectrum, ...spectrum]
  diffuser(b, pc, 0.419, 0.004, edge, -0.003, 0.062, 0.131).rotation.z = Math.PI / 2
  diffuser(b, pc, 0.201, 0.004, spectrum, 0.208, 0.062, 0.031).rotation.set(0, Math.PI / 2, Math.PI / 2)
  const glass = panoramicGlass(pc)
  addHardware(b, pc)
  const updateFans = addCoolingFans(b, pc)

  // Terminate the two monitor leads at the actual GPU plugs, even when the
  // tower moves. Return the strain reliefs in the desk's coordinate system.
  panel(-0.226, 0.2, 0.004, 0.003, 0.051, 0.169, steel)
  const displayPorts = [-0.052, -0.021].map((z) => {
    panel(-0.238, 0.2, z, 0.024, 0.014, 0.021)
    panel(-0.249, 0.2, z, 0.004, 0.015, 0.022, 0x58596a)
    panel(-0.255, 0.2, z, 0.01, 0.011, 0.013)
    return pc.localToWorld(new THREE.Vector3(-0.259, 0.2, z))
  })
  // Motherboard I/O above the graphics card. Keep the front headset
  // sockets free. The green line-out carries stereo, USB-A supplies 5 V.
  panel(-0.2265, 0.322, -0.041, 0.003, 0.134, 0.045, steel)
  const audio = (x, radius, length, color) => {
    b.cyl(pc, x, 0.278, -0.03, radius, radius, length, color, 10).rotation.z = Math.PI / 2
  }
  audio(-0.230, 0.0065, 0.004, 0x8bc85c)
  audio(-0.240, 0.005, 0.016, black)
  audio(-0.252, 0.0036, 0.008, graphite)
  panel(-0.230, 0.332, -0.052, 0.004, 0.016, 0.008, 0x94a2bc)
  panel(-0.241, 0.332, -0.052, 0.018, 0.015, 0.007, black)
  panel(-0.253, 0.332, -0.052, 0.006, 0.008, 0.006, graphite)
  const speakerPorts = {
    line: pc.localToWorld(new THREE.Vector3(-0.256, 0.278, -0.03)),
    usb: pc.localToWorld(new THREE.Vector3(-0.256, 0.332, -0.052)),
  }
  // PSU rear exhaust, rocker switch and IEC connector. The cable is
  // routed from the end of this boot to the under-desk distribution strip.
  panel(-0.226, 0.096, 0.055, 0.002, 0.064, 0.125, steel)
  for (let i = 0; i < 8; i++) panel(-0.2276, 0.075 + i * 0.006, 0.082, 0.0015, 0.003, 0.056)
  panel(-0.229, 0.098, 0.006, 0.004, 0.021, 0.012)
  panel(-0.232, 0.098, 0.006, 0.003, 0.017, 0.01, graphite).rotation.z = 0.13
  panel(-0.229, 0.098, 0.031, 0.004, 0.024, 0.033, graphite)
  panel(-0.242, 0.098, 0.031, 0.022, 0.019, 0.026)
  panel(-0.2565, 0.098, 0.031, 0.007, 0.014, 0.015, graphite)
  const powerPort = pc.localToWorld(new THREE.Vector3(-0.26, 0.098, 0.031))
  return { displayPorts, speakerPorts, powerPort, updateFans, glass }
}
