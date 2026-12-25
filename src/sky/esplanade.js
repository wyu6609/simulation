import { surfaceMaps, createShoreMaps } from '../surfaceMaps.js'
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildFerryLanding } from './ferryLanding.js'
import { buildPathStation } from './pathStation.js'
import { streetTrees } from './streetTrees.js'
import { buildGrundyPier } from './grundyPier.js'
import { buildExchangePlace, plazaStreets } from './exchangePlace.js'
import { cityLights } from './facade.js'
import { newportLots } from './newport.js'
import { trimCoast } from './coastRanges.js'
import { trimTowers } from './towerRanges.js'

// A compact static light map. Store contact occlusion and pools of lamplight
// separately, so a sunset or storm changes their balance without a rebake.
function promenadeLight() {
  const w = 1024, h = 448
  const data = new Uint8Array(w*h*2)
  function falloff(x, d, rx, rd, strength, channel = 0) {
    x = x*2 + w/2
    d *= 2
    rx *= 2
    rd *= 2
    for (let j = Math.max(0, Math.floor(d-rd)); j < Math.min(h,d+rd); j++) {
      for (let i = Math.max(0, Math.floor(x-rx)); i < Math.min(w,x+rx); i++) {
        const r = ((i+.5-x)/rx)**2 + ((j+.5-d)/rd)**2
        if (r >= 1) continue
        const k = 2*(i+j*w)+channel
        data[k] = Math.max(data[k], Math.round(strength*(1-r)**2*255))
      }
    }
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RGFormat)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return { texture, falloff }
}

const PAVER = 1, DECK = 2, ROAD = 3, LAWN = 4, LIGHT = 6, GLASS = 7

function promenadeMaterial(sky, map) {
  return new THREE.ShaderMaterial({
    uniforms: { ...sky, promenade: { value: map }, atlas: { value: surfaceMaps('shore',createShoreMaps).map } },
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      attribute vec4 finish;
      varying vec3 base, point;
      flat varying float surface;
      void main() {
        vec4 p = vec4(position,1.);
        base = finish.rgb * finish.rgb;
        surface = finish.a * 255.;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          #ifdef USE_INSTANCING_COLOR
            base *= instanceColor;
          #endif
        #endif
        point = (modelMatrix * p).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D promenade, atlas;
      uniform float gloom, fog, rain;
      uniform vec3 phase, mist;
      varying vec3 base, point;
      flat varying float surface;
      void main() {
        vec2 p = vec2(point.x,-point.z);
        vec3 n = normalize(cross(dFdx(point),dFdy(point)));
        vec3 v = normalize(cameraPosition-point);
        vec3 sun = normalize(vec3(-.58,.78,.32));
        float diffuse = max(0.,dot(n,sun));
        float up = max(0.,n.y);
        vec3 albedo = base;
        float lamps = phase.z + .53*phase.y;
        float light = 0.;
        float roughness = .82;
        float metal = 0.;
        vec4 swatch = texture2D(atlas,p/30.);
        vec2 grain = swatch.rg - .5;
        if (surface > .5 && surface < 4.5) {
          vec2 local = texture2D(promenade,clamp(vec2(.5+p.x/512.,p.y/224.),0.,1.)).rg;
          local *= 1.-smoothstep(246.,256.,abs(p.x));
          float shade = 1.-local.r*(1.-.42*gloom);
          albedo *= shade;
          light = local.g * .27;
          // Limestone pavers and the narrower, staggered planks on the pier.
          vec2 tile = p / (surface < 1.5 ? vec2(1.22,.82) : vec2(.25,3.6));
          vec2 fw = max(fwidth(tile),vec2(.001));
          if (surface < 2.5) {
            tile.y += .5*mod(floor(tile.x),2.);
            vec2 joint = abs(fract(tile+.5)-.5);
            vec2 seam = 1.-smoothstep(vec2(0.),fw*.68,joint);
            albedo *= 1.-.17*dot(seam, min(vec2(1.),.28/fw));
            // Larger joints cross every few paver courses. Fade dry
            // highlights toward the promenade on a wet, overcast day.
            if (surface < 1.5) {
              vec2 slab = abs(fract(p/vec2(7.32,4.92)+.5)-.5);
              vec2 mortar = 1.-smoothstep(vec2(.012),.014+fw/6.,slab);
              albedo *= 1.-.13*max(mortar.x,mortar.y);
              albedo *= 1.+.14*grain.x+.07*grain.y;
              // Inlaid dark granite bands run across the side walks and
              // frame the entrances. Keep the memorial stone unobstructed.
              vec2 court = vec2(abs(p.x),abs(p.y-92.));
              if (court.y<33. && length(court)>23.) {
                float band = abs(fract(court.y/8.2+.5)-.5);
                float accent = 1.-smoothstep(.085,.115,band);
                albedo *= mix(vec3(.91,.94,.98),vec3(.52,.56,.63),accent*.66);
                if (court.x<8. && court.y<26.) albedo *= vec3(1.17,1.17,1.14);
              }
            } else {
              float board = swatch.b;
              albedo *= .88+.24*board+.16*grain.x;
            }
          } else if (surface < 3.5) {
            albedo *= .95+.15*grain.x;
            if (p.y>124.89 && p.y<126.71) {
              // A dashed centre marking with breaks at the plaza crossing.
              float dash = step(.7,fract(p.x*.26))*step(8.,abs(p.x));
              albedo += vec3(.34)*dash*(1.-smoothstep(.05,.18,abs(p.y-125.8)));
            }
          } else {
            albedo *= 1.+.56*grain.x+.29*grain.y;
          }
          roughness -= .45*rain;
          albedo *= 1.-.25*rain;
        } else if (surface > 5.5 && surface < 6.5) {
          light = 1.3;
        } else if (surface > 6.5 && surface < 7.5) {
          roughness = .24;
          vec2 bay = fract(vec2(point.x-point.z,point.y)*vec2(.38,.29));
          float pane = step(.1,bay.x)*step(.29,bay.y);
          albedo *= 1.-.55*pane;
          light = pane*.18*max(0.,grain.x+.19);
        } else if (surface > 7.5) {
          if (surface < 9.5) {
            // Bronze patina and standing-seam roof metal.
            metal = surface < 8.5 ? .86 : .53;
            roughness = .32+.14*swatch.a;
            albedo *= 1.+.16*grain.y;
            if (surface > 8.5) {
              float ridge = abs(fract(p.x*1.53)-.5);
              albedo *= .92+.19*smoothstep(.19,.44,ridge);
            }
          } else if (surface < 10.5) {
            vec2 wood = vec2(p.x+.21*p.y,point.y+.7*p.y);
            float streak = texture2D(atlas,wood.yx/24.).b;
            albedo *= .80+.4*streak;
            roughness = .64-.3*rain;
          } else {
            albedo *= 1.+.16*grain.x+.1*grain.y;
            roughness = .57-.22*rain;
          }
          vec2 pool = texture2D(promenade,vec2(.5+p.x/512.,p.y/224.)).rg;
          light = pool.g*(.18+.32*up);
        }
        vec3 sky = phase.x*vec3(.61,.68,.76) + phase.y*vec3(.28,.26,.32)
                 + phase.z*vec3(.052,.08,.16);
        vec3 direct = phase.x*vec3(.54,.48,.37) + phase.y*vec3(.82,.32,.097);
        vec3 color = albedo * (sky*(.63+.37*up) + direct*diffuse*(1.-.82*gloom));
        float h = max(0.,dot(normalize(v+sun),n));
        if (metal > 0.) {
          // Schlick Fresnel with a GGX highlight and diffuse sky fill.
          float nv = max(.01,dot(n,v));
          float hv = max(.01,dot(normalize(v+sun),v));
          vec3 f0 = mix(vec3(.04),albedo,metal);
          vec3 F = f0+(1.-f0)*pow(1.-hv,5.);
          float a2 = pow(roughness,4.);
          float denom = 1.+h*h*(a2-1.);
          float k = (roughness+1.)*(roughness+1.)*.125;
          float spec = a2/(12.56637*denom*denom*mix(nv,1.,k)*mix(diffuse,1.,k));
          color *= 1.-metal*.48;
          color += F*(direct*spec*diffuse*(1.-gloom)+sky*(.32+.42*up));
        } else {
          color += direct*.11*pow(h,24.)*(1.-roughness)*(1.-.58*gloom);
        }
        if (abs(point.x)<4. && abs(point.z+92.)<4. && surface>7.5) {
          color += albedo*vec3(1.,.64,.32)*lamps*(.42+.56*max(0.,n.z));
        }
        color += vec3(1.,.51,.19)*lamps*light;
        color = mix(color,mist*mist,(.018+.035*gloom+.57*fog)*smoothstep(45.,310.,length(p)));
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  })
}

// Local plan coordinates are [east, north, elevation]. North points down -Z.
// All footpaths share one elevation, without coplanar overlays.
function surfaces(localTable = false) {
  const vertices = [], colors = [], indices = []
  function face(color, kind, a, b, c, d) {
    const i = vertices.length / 3
    for (const [x, depth, y] of d ? [a,b,c,d] : [a,b,c]) {
      vertices.push(x,y,-depth)
      colors.push(color >> 16, color >> 8 & 255, color & 255, kind)
    }
    indices.push(i,i+1,i+2)
    if (d) indices.push(i,i+2,i+3)
  }
  function top(color, kind, x0, x1, d0, d1, y = 0) {
    face(color,kind,[x0,d0,y],[x1,d0,y],[x1,d1,y],[x0,d1,y])
  }
  function wall(color, kind, x0, d0, x1, d1, y, end) {
    face(color,kind,[x0,d0,y],[x1,d1,y],[x1,d1,end],[x0,d0,end])
  }
  function box(color,x,d,y,w,l,h,kind = 0,cap = true) {
    const a = x-w/2, b = x+w/2, c = d-l/2, e = d+l/2
    if (cap) top(color,kind===7 ? 0 : kind,a,b,c,e,y+h)
    wall(color,kind,a,c,b,c,y,y+h)
    if (a < 10) wall(color,kind,b,c,b,e,y,y+h)
    if (b > -10) wall(color,kind,a,c,a,e,y,y+h)
    if (c < 12 && !localTable) wall(color,kind,a,e,b,e,y,y+h)
  }
  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3))
    g.setAttribute('finish', new THREE.Uint8BufferAttribute(colors,4,true))
    g.setIndex(indices)
    // Weld only like finishes. Keep shared positions split at metal,
    // glazing and painted boundaries so the flat surface selector survives.
    return mergeVertices(g,.00001)
  }
  return { face, top, wall, box, geometry }
}

function cafe() {
  const { face, box, geometry } = surfaces(true)
  const iron = 0x443d39
  box(iron,0,0,0,.11,.11,2.85)
  for (const sign of [-1,1]) {
    box(0xa47654,0,.95*sign,.37,.53,.47,.1)
    box(iron,0,.95*sign,0,.23,.26,.37)
    box(0x926040,0,1.17*sign,.47,.53,.07,.44)
  }
  const ring = (a,r,y) => [Math.cos(a)*r,Math.sin(a)*r,y]
  for (let i=0;i<8;i++) {
    const a = i*Math.PI/4, b = a + Math.PI/4
    face(0xb78c62,0,[0,0,.76],ring(a,.57,.76),ring(b,.57,.76))
    const left = ring(a,1.85,2.17), right = ring(b,1.85,2.17)
    face(i%2 ? 0xe3d3b5 : 0xfff8e7,0,[0,0,2.85],left,right)
    face(0xc0a883,0,left,right,ring(b,1.85,2.03),ring(a,1.85,2.03))
  }
  return geometry()
}

export function createEsplanade(sky, river, buildings, mobile = false) {
  const group = new THREE.Group()
  group.name = 'Newport esplanade'
  group.position.y = river+2
  group.updateMatrixWorld()
  const { texture, falloff } = promenadeLight()
  // Soft contact at the foot of each podium, including the shaded
  // colonnade behind the outer columns. Follow changes to the lot plan.
  for (const [,x,d,width,length] of newportLots) {
    for (const sign of [-1,1]) {
      for (let u=-width/2;u<=width/2;u+=1.5)
        falloff(x+u,d+sign*length/2,5.8,5.2,.61)
      for (let v=-length/2;v<=length/2;v+=1.5)
        falloff(x+sign*width/2,d+v,5.2,5.8,.61)
    }
  }
  const material = promenadeMaterial(sky, texture)
  const { geometry: leaf, material: foliage } = streetTrees(sky)
  const terrace = cafe()
  const stone = 0xb3ada3, iron = 0x384049, curb = 0xd1cabd, grass = 0x718146
  let seed = 923
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296

  // Submit central streets first so trimTowers can omit whole avenues
  // outside a portrait view. Group neighbours before sorting by distance
  // from the centre to avoid culling boxes spanning opposite shores.
  function orderStreets(items) {
    items.sort((a,b) => a[0]-b[0])
    const streets = []
    for (let i=0;i+16<=items.length;i+=16) streets.push(items.slice(i,i+16))
    streets.sort((a,b) => Math.abs(a[8][0])-Math.abs(b[8][0]))
    streets.forEach((street,i) => items.splice(16*i,16,...street))
  }

  // The desk and sill usually hide the entire park. Cull each depth band
  // independently, including its trees and tables.
  let batch = surfaces()
  const trees = [], lamps = [], tables = []
  function finish(name, extra) {
    const section = new THREE.Group()
    section.name = name
    const mesh = new THREE.Mesh(batch.geometry(),material)
    mesh.name = name + ' paving and furniture'
    trimCoast(mesh)
    section.add(mesh)
    if (Array.isArray(extra)) section.add(...extra)
    else if (extra) section.add(extra)
    for (const [geometry, items, label] of [[leaf,trees,'trees'],[terrace,tables,'cafe']]) {
      if (!items.length) continue
      const props = new THREE.InstancedMesh(geometry,geometry===leaf ? foliage : material,items.length)
      props.name = name + ' ' + label
      const m = new THREE.Matrix4(), scale = new THREE.Vector3()
      let coreCount
      if (geometry === leaf) {
        // Never remove the crown attached to a trunk. Only the smaller
        // overlapping leaf cards are optional, particularly across the pier.
        const core = items.filter(item=>!item[8])
        const extra = items.filter(item=>item[8])
        coreCount = core.length
        orderStreets(core)
        orderStreets(extra)
        items.splice(0,items.length,...core,...extra)
      }
      const eye = new THREE.Vector3(0,-group.position.y+1.5,0)
      const origin = new THREE.Vector3(), up = new THREE.Vector3(0,1,0)
      const turn = new THREE.Matrix4()
      items.forEach(([x,d,y,w,h,l,angle,color],i) => {
        origin.set(x,y,-d)
        if (geometry===leaf) {
          m.lookAt(eye,origin,up).multiply(turn.makeRotationZ(angle))
        } else m.makeRotationY(angle)
        m.scale(scale.set(w,h,l)).setPosition(origin)
        props.setMatrixAt(i,m)
        props.setColorAt(i,new THREE.Color(color))
      })
      if (geometry === leaf) trimTowers(props,sky.tier,coreCount)
      section.add(props)
      items.length = 0
    }
    addSection(section)
    batch = surfaces()
  }
  function addSection(section) {
    group.add(section)
    section.boundingBox = new THREE.Box3().setFromObject(section)
    // The court contains both a high residential block and low trees.
    // Allow the sill to hide its foreground without hiding the roof.
    for (const part of section.children) {
      part.userData.shoreBounds = new THREE.Box3().setFromObject(part)
    }
    buildings.push(section)
  }

  // Reuse one corner for poles, lanterns, seats, backrests and bollards.
  // Match surfaces.box's visible faces on either side of the apartment.
  // Near the centre a viewer can see either end, so retain both there.
  const parts = []
  function fitting(color,x,d,y,w,l,h,kind=0) {
    if (Math.abs(x)-w/2 < 10) return batch.box(color,x,d,y,w,l,h,kind)
    parts.push([x,d,y,w,l,h,color,kind])
  }
  function finishFittings() {
    const unit = surfaces(true)
    unit.top(0,0,-.5,.5,-.5,.5,1)
    unit.wall(0,0,-.5,-.5,.5,-.5,0,1)
    unit.wall(0,0,-.5,-.5,-.5,.5,0,1)
    const g = unit.geometry()
    // Per-part finish retains the surface ID and exact sRGB paint without
    // needing another draw for glowing lenses or metallic bollards.
    const paint = new THREE.InstancedBufferAttribute(new Uint8Array(parts.length*4),4,true)
    g.setAttribute('finish',paint)
    const props = new THREE.InstancedMesh(g,material,parts.length)
    props.name = 'Promenade lamps, benches and bollards'
    const m = new THREE.Matrix4(), scale = new THREE.Vector3()
    orderStreets(parts)
    parts.forEach(([x,d,y,w,l,h,color,kind],i) => {
      if (x<0) m.makeRotationY(Math.PI/2).scale(scale.set(l,h,w))
      else m.makeScale(w,h,l)
      props.setMatrixAt(i,m.setPosition(x,y,-d))
      paint.array.set([color>>16,color>>8&255,color&255,kind],i*4)
    })
    trimTowers(props)
    const section = new THREE.Group()
    section.name = 'Waterfront street furniture'
    section.add(props)
    addSection(section)
  }

  function planter(x,d,w,l) {
    const a = x-w/2, b = x+w/2, c = d-l/2, e = d+l/2
    batch.box(0x88877e,x,d,0,w,l,.45,0,false)
    batch.top(curb,0,a,b,c,c+.23,.45)
    batch.top(curb,0,a,b,e-.23,e,.45)
    batch.top(curb,0,a,a+.23,c+.23,e-.23,.45)
    batch.top(curb,0,b-.23,b,c+.23,e-.23,.45)
    batch.top(grass,LAWN,a+.23,b-.23,c+.23,e-.23,.45)
    falloff(x,d,w*.86+1,l*.86+1,.4)
  }
  function tree(x,d,r=3) {
    const h = r*(1.95+.5*random())
    const color = [0x557e48,0x678340,0x5c8049,0x486d4a,0x82964b][Math.floor(random()*5)]
    batch.box(0x59483b,x,d,0,.34,.34,h)
    trees.push([x,d,h,r,r*1.06,r,random()*5,color])
    for (let i=0;i<4;i++) {
      const a = i*1.57 + x
      const size = r*(.51+.18*random())
      const y = h + (random()-.46)*r
      if (mobile && i===3) continue
      trees.push([x+r*.64*Math.cos(a), d+r*.64*Math.sin(a), y,size,size,size,a,color,i>0 || d>=140])
    }
    falloff(x,d,r*1.5,r*1.5,.65)
    falloff(x+h*.63,d+h*.37,r*1.65,r*1.56,.62)
    for (let i=0;i<5;i++) {
      const a = i*1.257 + x
      falloff(x+h*.63+r*.68*Math.cos(a),d+h*.37+r*.68*Math.sin(a),r*.9,r*.93,.5)
    }
  }
  function lamp(x,d) {
    fitting(iron,x,d,0,.18,.18,4.32)
    fitting(0xf1cb8d,x,d,4.32,.44,.44,.62,LIGHT)
    fitting(iron,x,d,4.94,.63,.63,.14)
    lamps.push([x,4.63,-d,0,5])
    falloff(x,d,6,6,.68,1)
    falloff(x,d,.84,.84,.48)
  }
  function bench(x,d,across=false) {
    const w = across ? .64 : 2.34, l = across ? 2.34 : .64
    fitting(iron,x,d,0,w*.78,l*.78,.36)
    fitting(0xb67c51,x,d,.36,w,l,.13)
    fitting(0x8e5f40,x-(across ? .29 : 0),d-(across ? 0 : .29),.49,across ? .08 : w,across ? l : .08,.45)
    falloff(x,d,w*.84+.3,l*.84+.3,.67)
  }
  function table(x,d,paint,angle=0,scale=1) {
    const color = paint ?? [0xfff1db,0xf1c6ab,0xfffbf4,0xd7e3d9][Math.floor(random()*4)]
    tables.push([x,d,0,scale,scale,scale,angle,color])
    falloff(x+.7,d+.28,2.65,2.65,.62)
    falloff(x,d,1,1.8,.47)
    falloff(x,d,4.85,4.85,.45,1)
  }

  // Edge profiles run along the inside of the land boundary. Keep lamps
  // separate from the thinner railing balusters and timber fenders.
  function edge(x,d,u,v) {
    const length = Math.hypot(u-x,v-d)
    const dx = (u-x)/length, dd = (v-d)/length
    const px = t => x+dx*t+dd*.29, pd = t => d+dd*t-dx*.29
    batch.wall(0x6c7476,0,x,d,u,v,-2.1,0)
    for (const y of [.48,1.05])
      batch.wall(iron,0,px(0),pd(0),px(length),pd(length),y,y+.13)
    batch.top(iron,0,px(0)-Math.abs(dd)*.08,px(length)+Math.abs(dd)*.08,
      pd(0)-Math.abs(dx)*.08,pd(length)+Math.abs(dx)*.08,1.18)
    const n = Math.round(length/3)
    for (let i=0;i<n;i++) {
      const t = (i+.5)*length/n
      batch.wall(iron,0,px(t-.07),pd(t-.07),px(t+.07),pd(t+.07),0,1.1)
      if (i%5===1)
        batch.box(0x52453f,x+dx*t-dd*.25,d+dd*t+dx*.25,-2.1,.46,.46,2.28)
    }
    const lamps = Math.max(1,Math.round(length/17))
    for (let i=0;i<lamps;i++) {
      const t = (i+.5)*length/lamps
      // Keep the wide lantern cap clear of the adjacent pool terrace.
      lamp(px(t)+dd*.34,pd(t)-dx*.34)
    }
  }

  // Keep each depth band independently cullable, including the small
  // planting cards in the memorial court. All share one site light map.
  function site() {
    return {batch,sky,texture,falloff,lamps,tree,table,lamp,planter,bench,fitting,mobile}
  }
  buildGrundyPier(site())
  finish('J. Owen Grundy Pier')
  finish('Hudson ferry landing', buildFerryLanding({...site(), material, surfaces}))
  finish('Exchange Place PATH',buildPathStation(site()))

  batch.top(stone,PAVER,-470,-43,132,208)
  edge(-470,208,-43,208)
  edge(-43,208,-43,132)
  for (const x of [-139,-128,-117,-106,-95]) {
    planter(x,186,8.5,15)
    tree(x,182,3.1)
    tree(x,190,3.5)
    bench(x,194.6)
  }
  for (const x of [-80,-69,-58,-47]) bench(x,194.6)
  for (const x of [-163,-175]) bench(x,195.4)
  for (const x of [-80,-68,-56]) {
    planter(x,140,9,10)
    tree(x,140,3.6)
  }
  for (let x=-233;x<=-195;x+=12) tree(x,190,4.15)
  finish('West promenade')

  // The two-way cycle track is flush with the promenade. Edges stop
  // at the landward openings into the playground and timber boardwalk.
  batch.top(0xb3b2b0,PAVER,-470,470,118,124.76)
  batch.top(0xe0ded5,0,-470,470,124.76,124.9)
  batch.top(0x7e8a85,ROAD,-470,470,124.9,126.7)
  batch.top(0xe0ded5,0,-470,470,126.7,126.84)
  batch.top(0xc3ada0,PAVER,-470,470,126.84,132)
  edge(-43,132,-33,132)
  edge(13,132,36,132)
  edge(46,132,470,132)
  for (const x of [-165,-146,-127,-108,-89,-70,-53,44,63,82,101,120,139,158,177,196,215,234]) {
    const tight = x===139 || x===158 || x===177
    const d = tight ? 121.65 : 120.6
    planter(x,d,12.8,tight ? 3.4 : 5)
    for (const shift of [-3.85,3.85]) tree(x+shift,d,tight ? 1.35 : 2.66+random()*.66)
    bench(x,123.82)
    lamp(x+7.65,122)
  }
  finish('Hudson River promenade')

  // The two approach streets end outside the pedestrian court. Pave
  // the square around the circle with abutting tiles, never overlays.
  const asphalt = 0x55595c
  batch.top(stone,PAVER,-470,-91,-100,118)
  batch.top(stone,PAVER,124,470,-100,118)
  batch.top(stone,PAVER,-81,114,-100,55)
  batch.top(stone,PAVER,-81,-41,55,75)
  batch.top(stone,PAVER,41,114,55,75)
  for (const x of [-91,114]) {
    batch.top(asphalt,ROAD,x,x+10,-100,75)
    for (let d=1;d<70;d+=5) batch.top(0xefdfb7,0,x+4.9,x+5.1,d,d+2,.05)
    for (let u=x+.83;u<x+9.7;u+=1.1) batch.top(0xdcdad4,0,u,u+.53,70,72.6,.05)
  }
  for (const [x0,x1,cross] of [[-91,-41,-78],[41,124,111]]) {
    batch.top(stone,PAVER,x0,x1,85,99)
    if (x0<0) batch.top(stone,PAVER,-91,-86,99,118)
    else batch.top(stone,PAVER,109,124,99,118)
    batch.top(asphalt,ROAD,x0,x1,75,85)
    for (let x=x0+4;x<x1-3;x+=5)
      if (Math.abs(x-cross)>3) batch.top(0xdad5bb,0,x-1,x+1,79.87,80.13,.025)
    const end = x0<0 ? x1 : x0
    const dir = Math.sign(end)
    for (let i=0;i<7;i++) {
      const d = 75.65+i*1.44
      fitting(0x555355,end-dir*.6,d,0,.36,.36,.97)
      fitting(curb,end-dir*.6,d,.97,.38,.38,.12)
      falloff(end-dir*.6,d,.9,.9,.55)
    }
    batch.top(curb,0,end+dir*.72,end+dir*1.15,75,85,.028)
    for (let d=75.8;d<84.5;d+=1.1) batch.top(0xdcdad4,0,cross-1.5,cross+1.5,d,d+.58,.025)
    for (const d of [67,93]) {
      for (let x=x0+7;x<x1-5;x+=12) {
        if (d===67 && (x<-76 || x>109)) continue
        if (d===93 && Math.abs(x)<=60) continue // direct access to both PATH stairs
        planter(x,d,9.7,9.5)
        tree(x,d,3.4+random()*1.25)
      }
    }
    for (let x=x0+5;x<x1-3;x+=14) if (x>-80 && x<112) lamp(x,73)
  }
  batch.top(0xb9b6b0,PAVER,-41,41,55,66)
  for (const sign of [-1,1]) {
    batch.top(0xb8b8b4,PAVER,26*sign,29*sign,66,118)
    batch.top(0x929398,PAVER,29*sign,30*sign,66,118)
    batch.top(0xc6c3bd,PAVER,30*sign,41*sign,66,118)
  }
  plazaStreets(site())
  const borders = buildExchangePlace(site())
  finish('Exchange Place Plaza',borders)

  for (let x=-185;x<170;x+=10) {
    if ((x>-97 && x<-76) || (x>107 && x<130)) continue
    planter(x,43,8.92,11.5)
    tree(x+random()*1.8-1,41+random()*5,3.55+random()*1.3)
  }
  for (let x=-430;x<=430;x+=42) {
    if ((x>-109 && x<-63) || (x>96 && x<142)) continue
    const h = 12+Math.floor(random()*7)*3.2
    batch.box(0x858684,x,11,0,34,29,h,GLASS)
    batch.box(0xa3a19a,x,11,h,34.5,29.5,.42)
    batch.box(0x686b69,x-3,10,h+.42,12,8,2)
    for (const d of [5,13,21]) batch.box(0xc3c6c3,x+10,d,h+.42,4.2,5,.86)
  }
  finish('Arrival streets')

  // Continue the street grid around both edges of the window. The low
  // perimeter blocks, podiums and roof plant share a draw per side.
  const walls = [0x817a71,0x997961,0x83939a,0x6e8088,0x8c9291]
  function block(x,d,width,length) {
    const w = width-6-random()*4, l = length-6-random()*5
    const h = (5+Math.floor(random()*12))*3.25
    const paint = walls[Math.floor(random()*walls.length)]
    batch.box(0x635c55,x,d,0,width,length,6.4,GLASS)
    batch.box(curb,x,d,6.4,width+.6,length+.6,.4)
    batch.box(paint,x,d,6.8,w,l,h,GLASS)
    batch.box(0xabaca7,x,d,h+6.8,w+.6,l+.6,.54)
    batch.box(0x777e7e,x-2,d,h+7.34,8,9,2.46)
    for (const shift of [-3,3]) {
      batch.box(0x596468,x+5,d+shift,h+7.34,3.45,4.5,1.45)
    }
  }
  block(-157,79,29,31)
  for (let x=-226;x<=-189;x+=13) tree(x,73,4.3)
  finish('River Drive court')
  for (const side of [-1,1]) {
    const west = side<0, lane = west ? 117 : 45
    const x0 = west ? -470 : 250, x1 = west ? -239 : 470
    batch.top(asphalt,ROAD,x0,x1,lane-4.2,lane+4.2,.04)
    for (let x=x0+2;x<x1-1;x+=6) batch.top(curb,0,x-1.2,x+1.2,lane-.13,lane+.13,.075)
    for (let x=268; x<462; x+=46) {
      block(x*side,west ? 77 : 82,35,west ? 39 : 34)
      if (west) block(-x,152,34,36)
    }
    for (let x=253;x<463;x+=12) {
      const d = west ? 187 : 115
      const h = 6+3*random()
      batch.box(0x59483b,x*side,d,0,.44,.44,h)
      trees.push([x*side,d,h,4.3,3.9,4.1,random()*3,random()<.5 ? 0x648157 : 0x7e924a])
      if (x%24===13) lamp(x*side,lane+6)
    }
    finish(west ? 'West boulevard' : 'East boulevard')
  }
  finishFittings()
  // All lamp pools already share the static light map. One additive
  // points pass handles the halos, with all offscreen points clipped
  // before rasterization. Keep it out of the seated desk view.
  const glow = new THREE.Group()
  glow.add(cityLights(sky,lamps))
  glow.name = 'Esplanade lamplight'
  group.add(glow)
  glow.boundingBox = new THREE.Box3().setFromObject(glow).expandByScalar(3)
  buildings.push(glow)
  return group
}
