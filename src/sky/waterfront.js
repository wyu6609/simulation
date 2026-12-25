import * as THREE from 'three'
import { trimCoast } from './coastRanges.js'
import { cityLights } from './facade.js'
import { manhattanBerth } from './ferrySchedule.js'

// Metres relative to mean water level. From across the Hudson the bulkhead
// is only a few pixels high. Keep its wet toe, masonry and coping in broad
// courses, with the heads of the piers projecting well clear of the shore.
export function createWaterfront(sky, river, mobile = false) {
  const shore = new THREE.Group()
  shore.name = 'Manhattan waterfront'
  shore.position.y = river
  const points = [], paint = [], indices = [], lights = []
  let seed = 2701
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  // Bake the faces of all the piers into a single opaque draw. RGB stores
  // daylight paint in sRGB bytes. Alpha stores local lamplight strength.
  function vertex([x, y, z, glow = 0], color) {
    points.push(x, y, z)
    paint.push(color >> 16, (color >> 8) & 255, color & 255, glow)
  }
  function face(color, a, b, c, d) {
    const n = points.length / 3
    vertex(a, color)
    vertex(b, color)
    vertex(c, color)
    indices.push(n, n + 1, n + 2)
    if (d) {
      vertex(d, color)
      indices.push(n, n + 2, n + 3)
    }
  }
  function front(color, x0, x1, y0, y1, z, glow = 0) {
    face(color, [x0,y0,z,glow], [x1,y0,z,glow], [x1,y1,z,glow], [x0,y1,z,glow])
  }
  const iron = 0x394355, coping = 0xc1bcb1, timber = 0x735649
  const level = 4.2
  function lamp(x, z, top, pavement, modern = false) {
    const y = top + (modern ? 7.6 : 5.9)
    front(iron, x - 0.31, x + 0.31, top, y, z)
    if (!modern) {
      face(iron, [x-1.1,y+0.6,z], [x+1.1,y+0.6,z], [x,y+1.6,z])
      front(0xd7b787, x - 0.68, x + 0.68, y - 0.76, y + 0.6, z, 228)
    } else front(iron, x - 0.38, x + 2.3, y, y + 0.56, z)
    lights.push([x + Number(modern), y, z + 0.7, Number(modern), modern ? 7.6 : 9.5])
    // The falloff lives on the paving, independent of the point halo.
    const center = [x,top+0.16,z,86]
    const a = [x-9,top+0.16,z], b = [x,top+0.16,z-7]
    const c = [x+9,top+0.16,z], d = [x,top+0.16,z+3]
    face(pavement, a, b, center, d)
    face(pavement, c, d, center, b)
  }

  function grove(x, z, h, secondary = false) {
    const w = h * (0.34 + random() * 0.2)
    const leaf = random() > 0.5 ? 0x819052 : 0x708960
    // Consume the same seed on phones so the coast and lamps stay put.
    if (secondary && mobile) return
    const top = h + level, low = level + 2.4, mid = top - 0.45*h
    front(0x554e49, x-0.7, x+0.7, level, mid, z)
    const crown = [x+w*0.23,top,z]
    const west = [x-w,mid,z], east = [x+w,mid-0.7,z], fork = [x,mid-1,z+2]
    face(0x536952, west, [x-w*0.63,top-1.8,z], crown, fork)
    face(leaf, fork, crown, [x+0.78*w,top-2.3,z], east)
    face(0x304d47, west, fork, [x+0.38*w,low,z], [x-w*0.74,low+1,z])
    face(0x405b46, fork, east, [x+0.38*w,low,z])
  }

  // Wide industrial slips alternate with narrower public park and ferry
  // piers. Negative lengths designate timber decking and piles.
  const piers = [
    [-3220,82,185], [-2770,42,-132], [-2260,93,219], [-1940,43,118],
    [-1580,56,-174], [-1325,84,204], [-935,38,-113], [-698,92,230],
    [-465,48,134], [-262,34,-106], [58,66,184], [334,48,-143],
    [556,102,206], [752,51,-94], [1094,70,183], [1455,60,-163],
    [1870,116,244], [2245,50,-116], [2655,64,158], [3140,88,201],
  ]
  const bridge = manhattanBerth.x + 13
  const walls = [0x746765, 0x867e72, 0x65534e, 0x575760, 0x928776]
  for (let a = -3500; a < 3500;) {
    const b = Math.min(3500, a + 93 + 157*random())
    const modern = random() < 0.39
    const stone = modern ? 0xafaba3 : walls[Math.floor(random()*walls.length)]
    const path = modern ? 0xbab3a9 : 0x9e9184
    front(0x353e43, a,b,-1,1.1,-1250)
    front(stone, a,b,1.1,3.4,-1250)
    front(coping, a,b,3.4,level,-1250)
    face(path, [a,level,-1279], [b,level,-1279], [b,level,-1250], [a,level,-1250])
    if (!modern) {
      for (let x = a+5; x < b-2; x += 15) {
        if (Math.abs(x-bridge)>6) front(timber, x,x+1.8,0,4.55,-1249.4)
      }
    }
    const gap = modern ? 42 : 33
    const park = random() < 0.47
    for (let x = a+13; x < b-8; x += gap) {
      if (piers.some(([mid, w]) => Math.abs(x-mid) < w/2+8)) continue
      lamp(x, -1254, level, path, modern)
      if (park) {
        grove(x+6, -1266, 10 + random()*7)
        grove(x-8, -1271, 8 + random()*6, true)
      }
      front(iron, x-11,x+10,level+1.1,level+1.55,-1251)
      for (const post of [x-11,x+10]) front(iron, post-0.22,post+0.22,level,level+1.55,-1251)
    }
    a = b
  }

  // The distant end caps meet the ground slab at grazing view angles.
  for (const side of [-1, 1]) {
    const a = side*3500, b = side*7550
    front(0x6a6660, a,b,-1,level,-1250)
    face(0x908578, [a,level,-1279], [b,level,-1279], [b,level,-1250], [a,level,-1250])
  }

  // Gabled freight sheds retain their high clerestories. The ferry terminal
  // uses a shallow gull-wing canopy and a continuous blue glass waiting room.
  function shed(x, width, end, terminal) {
    const a = x-width/2, b = x+width/2
    const h = level + (terminal ? 8.8 : 10.6), back = -1240
    const ridge = h + (terminal ? -1.7 : 4.8)
    const stone = terminal ? 0x91aeb9 : 0xa0614a
    front(stone, a,b,level,Math.min(ridge, h),end)
    if (terminal) {
      face(stone, [a,ridge,end], [a,h,end], [x,ridge,end])
      face(stone, [b,ridge,end], [b,h,end], [x,ridge,end])
    } else face(0xbc785e, [a,h,end], [b,h,end], [x,ridge,end])
    for (const side of [-1,1]) {
      const u = x+side*width/2, v = u+side*1.5
      face(terminal ? 0x527489 : 0x774443, [u,level,back], [u,h,back], [u,h,end], [u,level,end])
      const roof = side > 0 ? 0xc4c4ba : 0x78899a
      face(roof, [v,h,back], [v,h,end+2], [x,ridge,end+2], [x,ridge,back])
      // Runs of roof glass follow the pitch, broken at each expansion joint.
      const pane = (t, z) => [x+(v-x)*t, ridge+(h-ridge)*t+0.35, z, terminal ? 46 : 12]
      for (let z = back+6; z < end-22; z += 36) {
        face(0x536775, pane(0.27,z), pane(0.53,z), pane(0.53,z+21), pane(0.27,z+21))
      }
      // Loading bays read as alternating shadow and light through the trusses.
      for (let z = end-8; z > back+8; z -= 14) {
        const wall = u+side*0.4
        const lit = (z+side)%3 ? 65 : 0
        face(0x384452, [wall,level,z,lit], [wall,h-2,z,lit],
          [wall,h-2,z-10,lit], [wall,level,z-10,lit])
      }
      if (terminal) {
        front(iron, u-0.5,u+0.5,level,h+7,end)
        lights.push([u,h+7,end,1,7])
      }
    }
    const bays = Math.max(3, Math.round(width/(terminal ? 5 : 9)))
    const spacing = width/bays
    for (let i = 0; i < bays; i++) {
      const left = a + spacing*i + 0.7
      front(terminal ? 0x476c81 : 0x393c4a, left,left+spacing-1.4,level+0.5,h-2,end+0.6,
        i%4 === 1 ? 8 : terminal ? 158 : 40)
    }
    front(coping, a-2,b+2,h-2,h-1.15,end+1)
    if (!terminal) {
      front(0x657280, x-width*0.2,x+width*0.2,h+3,h+5,end-6)
      front(0xc3c8bd, x-width*0.23,x+width*0.23,h+5,h+6,end-6)
    }
  }

  for (const [x, width, reach] of piers) {
    const wood = reach < 0, end = -1250+Math.abs(reach)
    const a = x-width/2, b = x+width/2, top = level
    const terrace = wood ? 0x9a795b : 0xbab5aa
    const fascia = wood ? timber : 0x737786
    face(terrace, [a,top,-1250], [b,top,-1250], [b,top,end], [a,top,end])
    front(fascia, a,b,2.4,top,end)
    front(iron, a,b,top+1.1,top+1.56,end)
    for (let u = a+1; u <= b-1; u += wood ? 6 : 10) {
      front(wood ? 0x53423f : 0x474755, u-1,u+1,-0.6,top+0.15,end+0.8)
      front(iron, u-0.26,u+0.26,top,top+1.2,end)
    }
    for (const side of [-1,1]) {
      const u = x + side*width/2
      const base = wood ? 2.4 : -0.5
      face(fascia, [u,base,-1250], [u,top,-1250], [u,top,end], [u,base,end])
      face(iron, [u,top+1.1,-1250], [u,top+1.5,-1250], [u,top+1.5,end], [u,top+1.1,end])
      for (let z = end-5; z > -1250; z -= 13) {
        const outer = u+side*0.5
        face(wood ? timber : iron, [outer,0,z], [outer,top+1.5,z],
          [outer,top+1.5,z-1.4], [outer,0,z-1.4])
      }
      for (let z = end-10; z > -1240; z -= 52) lamp(u-side*9,z,top,terrace,!wood)
      lights.push([u,top+1.8,end+1,side < 0 ? 0 : 3,8])
      // Timber fenders project past the berth, separate from the seawall.
      if (width > 62) {
        const post = u-side*5
        front(0x362e32, post-1.7,post+1.7,-0.3,6.8,end+9)
        front(0xb0a89d, post-1.7,post+1.7,6.8,7.7,end+9)
      }
    }
    if (width > 62) shed(x, width-27, end-24, width < 90)
    else if (wood) {
      for (let z = end-29; z > -1234; z -= 18) grove(x+3*Math.sin(z), z, 8+random()*4)
    }
  }

  // Brookfield Place ferry terminal. The gangway climbs to the gap in
  // the promenade railing. Keep the whole float behind the fender line
  // so the shuttle can leave either end of this broadside berth.
  {
    const { x, depth } = manhattanBerth
    const lip = -(depth+4.75+.6), back = lip-54, deck = 1.74
    const left = x-35, right = x+35
    const enamel = 0xe3e9ed, rubber = 0x273142, glass = 0x436680
    face(0xb4b5aa,[left,deck,lip],[left,deck,back],[right,deck,back],[right,deck,lip])
    front(0x355577,left,right,-.45,deck,lip)
    for (const u of [x-29,x-13,x-5,x+6,x+29]) {
      front(rubber,u-1.25,u+1.25,-.38,deck+.54,lip+.6)
    }
    for (const side of [-1,1]) {
      const edge = x+side*35, u = bridge+side*5
      face(iron,[edge,-.45,lip],[edge,deck,lip],[edge,deck,back],[edge,-.45,back])
      face(iron,[u,deck-1.2,back],[u,deck,back],[u,level,-1250],[u,level-1.2,-1250])
      face(iron,[u,deck+1,back],[u,deck+1.48,back],[u,level+1.48,-1250],[u,level+1,-1250])
      front(iron,edge-1,edge+1,0,8,lip-1)
      front(enamel,edge-1,edge+1,8,9,lip-1)
      lights.push([edge,9,lip,side<0 ? 0 : 3,9])
    }
    face(coping,[bridge-5,deck,back],[bridge+5,deck,back],[bridge+5,level,-1250],[bridge-5,level,-1250])
    for (let z = back-22; z > -1250; z -= 37) {
      const y = THREE.MathUtils.lerp(deck,level,(back-z)/(1250+back))
      front(iron,bridge-5.5,bridge-4.5,-.4,y+5,z)
      front(iron,bridge+4.5,bridge+5.5,-.4,y+1.5,z)
      lights.push([bridge-5,y+5,z,1,7])
    }

    // Paired shallow sail roofs, translucent blue waiting bays and
    // warm boarding gates. All share the coastline draw and reflection.
    const hall = lip-13, eaves = 9.4
    front(iron,x-30,x+30,deck,eaves,hall)
    for (let i=0;i<12;i++) {
      const u = x-29.5+i*5
      front(glass,u,u+4,deck+.36,eaves-.6,hall+.24,i%4===0 ? 31 : 112)
    }
    for (const side of [-1,1]) {
      const post = x+side*15
      front(enamel,post-0.72,post+.72,deck,22,hall+2)
      lights.push([post,22,hall+2,1,7],[post,6.4,hall+3,0,8])
      front(0x34749d,post-3.5,post+3.5,deck,6.4,hall+2.2)
      front(enamel,post-3.5,post+3.5,6.4,7.25,hall+2.2,175)
      const edge = x+side*30
      face(glass,[edge,deck,hall],[edge,eaves,hall],[edge,eaves,back+5],[edge,deck,back+5])
      for (const wing of [-1,1]) {
        const a = post+wing*15
        face(wing>0 ? 0xafbfce : enamel,[post,eaves,hall+6],[a,14,hall+6],
          [a,14,back+5],[post,eaves,back+5])
        face(0xf4f6f3,[post,eaves,hall+6],[post,eaves-1,hall+6],[a,13,hall+6],[a,14,hall+6])
        face(coping,[post,22,hall+2],[post,21,hall+2],[a,13,hall+6],[a,14,hall+6])
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('finish', new THREE.Uint8BufferAttribute(paint, 4, true))
  geometry.setIndex(indices)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const material = new THREE.ShaderMaterial({
    uniforms: sky,
    toneMapped: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 finish;
      uniform vec3 phase, mist;
      uniform float gloom, fog;
      varying vec3 tint;
      void main() {
        vec3 base = finish.rgb * finish.rgb;
        vec3 light = phase.x * vec3(.96,1.,1.08) + phase.y * vec3(1.13,.56,.42)
          + phase.z * vec3(.068,.112,.255);
        tint = base * light * (1. - .26*gloom);
        tint += finish.a * (phase.z + .45*phase.y) * vec3(1.,.51,.17);
        float air = .049 + .105*gloom + .068*smoothstep(700.,3100.,abs(position.x));
        tint = mix(tint, mist*mist, mix(air,.92,fog));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      void main() {
        gl_FragColor = vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const piersMesh = new THREE.Mesh(geometry, material)
  piersMesh.name = 'Hudson piers and promenade'
  trimCoast(piersMesh)
  shore.add(piersMesh, cityLights(sky, lights))
  return shore
}
