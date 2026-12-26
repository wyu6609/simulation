import * as T from 'three'
import { studioLight } from './studioLighting.js'

export const bays = [-7.4,-4,0,4,7.4]
export const dividers = [-9.08,-5.7,-2.25,2.25,5.7,9.08]
export const lightsX = [-6.2,0,6.2]
export const lightsZ = [-5.4,-1,3.2]
const names = ['036','037','038','039','040']

function finish(name, w, h, paint) {
  // Layout and collision tests run without a DOM. Only the two painted
  // finishes need a raster context, and only when entering the garage.
  if (typeof document==='undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  paint(canvas.getContext('2d'),w,h)
  const map = new T.CanvasTexture(canvas)
  map.name = name
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// One small shared aggregate. Walls take the mottled albedo. The sealed
// floor uses its filtered high frequencies for roughness and polish.
export function aggregate() {
  const tile = new Uint8Array(128*128)
  let seed = 572
  for (let i=0;i<tile.length;i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    tile[i] = (seed&63)===0 ? 144 : 219+(seed>>>27)
  }
  const map = new T.DataTexture(tile,128,128,T.RedFormat)
  map.name='B1 concrete aggregate'
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// Both instanced finishes use the same contact shading as the original
// baked batches. All instances are static in garage coordinates.
export const fixtureAmbient = `
  vec3 b1Point = (instanceMatrix*vec4(position,1.)).xyz;
  float b1Ny = normalize(mat3(instanceMatrix)*normal).y;
  float b1Edge = max(0.,1.-min(b1Point.y,3.15-b1Point.y)/.84);
  vColor.rgb *= (.99-.39*b1Edge)*(.92+.08*b1Ny);`

export function concrete(grain) {
  const material = new T.MeshStandardMaterial({map:grain,roughness:.81})
  material.onBeforeCompile = shader => {
    // The precast soffit receives bounced light even though its normal
    // points away from both key lights. Project the fixture layout onto
    // the slab and wash the numbered wall plaques without extra lights.
    shader.vertexShader = 'varying vec3 b1Local;\n'+shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
      ${fixtureAmbient}
      b1Local = b1Point;
      vMapUv = vec2(b1Local.x+b1Local.z,b1Local.y+b1Local.z*abs(b1Ny))*.53;`)
    if (material.defines.B1_STONE) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>',studioLight)
    shader.fragmentShader = 'varying vec3 b1Local;\n'+shader.fragmentShader
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= texture2D(map, vMapUv).rrr;')
      .replace('#include <opaque_fragment>', `
        vec3 p = b1Local;
        float level = smoothstep(2.74,3.16,p.y);
        float dx = abs(p.x-clamp(floor(p.x/6.2+.5),-1.,1.)*6.2);
        float dz = min(abs(p.z-3.2),min(abs(p.z+1.),abs(p.z+5.4)));
        vec2 edge = max(vec2(dx-1.36,dz-.066),0.);
        float halo = 1./(1.+dot(edge,edge)*6.);
        vec2 wall = vec2(abs(p.x)-3.9*floor(abs(p.x)/3.9+.5),p.y-2.38);
        float wash = (1.-smoothstep(-7.96,-7.68,p.z))/(1.+dot(wall,wall)*1.6);
        float bounce = .15+.56*level+1.32*level*halo+.68*wash;
        outgoingLight += diffuseColor.rgb * vec3(.92,.96,1.) * bounce;
        #include <opaque_fragment>`)

  }
  return material
}

function pavement(ctx,w,h,objects) {
  // Paint once, in plan metres. Keep parking lines flush with the epoxy
  // and give both them and the tire scuffs trilinear mip filtering.
  ctx.scale(w/20,h/16)
  ctx.translate(10,8)
  ctx.fillStyle='#75787b'
  ctx.fillRect(-10,-8,20,16)
  function pool(x,z,rx,rz,color) {
    ctx.save()
    ctx.translate(x,z)
    ctx.scale(rx,rz)
    const gradient = ctx.createRadialGradient(0,0,0,0,0,1)
    gradient.addColorStop(0,color)
    gradient.addColorStop(1,color.slice(0,7)+'00')
    ctx.fillStyle=gradient
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  for (const x of lightsX) for (const z of lightsZ) pool(x,z,5,4,'#e5f4ff31')
  pool(-2.65,7.45,3.5,2.4,'#fedfa34f')
  let seed=748
  const random=() => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for (let i=0;i<630;i++) {
    const r=.18+random()*1.35
    pool(random()*20-10,random()*16-8,r*1.37,r,i%3 ? '#221a1910' : '#ffffff0d')
  }
  for (const side of [-1,1]) {
    for (let z=-8;z<9;z+=1.4) pool(side*10,z,.94,2.6,'#0e142356')
    for (let x=-10;x<11;x+=1.4) pool(x,side*8,2.6,.94,'#0e142356')
  }
  ctx.fillStyle='#30343b66'
  for (const z of [-6.4,-2.2,2,6.2]) ctx.fillRect(-10,z,20,.028)
  for (const x of [-8,-5,-1.5,1.5,5,8]) ctx.fillRect(x,-8,.028,16)
  ctx.fillStyle='#e1e2d5'
  for (const x of dividers) ctx.fillRect(x-.046,-5.74,.092,6.33)
  ctx.fillRect(-9.08,-5.74,18.16,.092)
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.font='bold 26px Arial,sans-serif'
  for (const [i,x] of bays.entries()) {
    ctx.fillRect(dividers[i],.49,.46,.1)
    ctx.fillRect(dividers[i+1]-.46,.49,.46,.1)
    ctx.save()
    ctx.translate(x,.45)
    ctx.scale(.016,.019)
    ctx.fillText(names[i],0,0)
    ctx.restore()
  }
  // Faint rubber transfer, darker along the edges of each tread. The two
  // wheels trace different radii as the car turns into the aisle.
  for (const [i,x] of bays.entries()) {
    for (const side of [-1,1]) {
      const s=x+side*.78, dir=i>2 ? -1 : 1
      for (let k=-3;k<=3;k++) {
        const a=s+k*.031
        const fade = ctx.createLinearGradient(a,0,a+dir*6,0)
        fade.addColorStop(0,k%3 ? '#23212713' : '#17171c18')
        fade.addColorStop(.5,'#1b171b0d')
        fade.addColorStop(1,'#1b171b00')
        ctx.strokeStyle=fade
        ctx.lineWidth=.036
        ctx.beginPath()
        ctx.moveTo(a,-4.45)
        ctx.lineTo(a,-1.1)
        ctx.bezierCurveTo(a,1.5,a+dir*1.8,3.31-side*.78*dir,a+dir*6,3.4-side*.78*dir)
        ctx.stroke()
      }
    }
    for (let z=-4.15;z<-.30;z+=.41) {
      pool(x,z,1.53,1.2,'#0a0b1078')
      pool(x,z,1.17,.68,'#12161cba')
    }
    for (const z of [-3.78,-.89]) {
      for (const side of [-1,1]) pool(x+side*.8,z,.36,.52,'#000003ce')
    }
  }
  // A dashed walking strip continues from the elevator to the exit.
  ctx.fillStyle='#daa64b'
  for (let x=-10;x<10;x+=.96) ctx.fillRect(x,5.93,.6,.065)
  ctx.fillStyle='#ecebe0'
  for (const x of [-6,5.8]) {
    ctx.beginPath()
    ctx.moveTo(x-1,3.14)
    for (const [a,b] of [[.28,-.08],[.28,-.41],[1,0],[.28,.41],[.28,.08],[-1,.08]]) ctx.lineTo(x+a,3.22+b)
    ctx.fill()
  }
  // Store local contact in the spare alpha channel. Apply it *after*
  // specular highlights and probe illumination so the polished floor
  // does not shine through tires or the dark space below each engine.
  ctx.globalCompositeOperation='destination-out'
  for (const [i,x] of bays.entries()) {
    const axle=[1.37,1.414,1.345,1.42,1.306][i]
    for(let z=-4.25;z<-.25;z+=.38) {
      pool(x,z,1.84,1.39,'#0000005b')
      pool(x,z,1.32,.89,'#0000009a')
    }
    for(const sign of [-1,1]) {
      const z=-2.35+sign*axle
      for(const side of [-1,1]) {
        pool(x+side*.8,z,.43,.66,'#000000ef')
        pool(x+side*.8,z,.24,.33,'#000000fa')
      }
    }
  }
  for (const {x,z,w,d} of objects) {
    pool(x,z,w+.48,d+.48,'#00000072')
    pool(x,z,w*.72+.2,d*.72+.2,'#000000e0')
  }
  for(let z=-8;z<=8;z+=.55) {
    pool(-10,z,.73,1.2,'#00000072')
    pool(10,z,.73,1.2,'#00000072')
  }
  for(let x=-10;x<=10;x+=.55) {
    pool(x,-8,1.2,.73,'#00000072')
    pool(x,8,1.2,.73,'#00000072')
  }
}

// Reflect virtual horizontal slices instead of rendering the cars a
// second time. The footprint, beltline, glass and LED highlights obey
// the eye position, with widening falloff towards grazing angles.
const reflections = `
  varying vec3 garagePoint;
  uniform sampler2D aggregateMap;
  uniform vec2 pearlLamps;
  vec4 carSlice(vec2 p, vec2 halfSize, float blur, float body) {
    float x = abs(p.x);
    float slot = x<2. ? 0. : x<5.7 ? 4. : 7.4;
    vec2 local = abs(vec2(x-slot,p.y+2.35));
    float d = length(max(local-halfSize,0.));
    float alpha = 1.-smoothstep(.04,blur,d);
    bool white = p.x > -5.7 && p.x < 2.;
    vec3 paint = white ? vec3(.62,.64,.66) :
      p.x>5.7 ? vec3(.27,.29,.32) : vec3(.027,.034,.047);
    return vec4(mix(vec3(.016,.022,.032),paint,body),alpha);
  }
  vec3 polish(vec3 color) {
    vec2 p = garagePoint.xz;
    float textureDetail = texture2D(aggregateMap,p*.62).r - .919;
    // Epoxy retains a soft, mottled aggregate under the polished seal.
    float mottling = texture2D(aggregateMap,p*.094).r - .919;
    #ifdef B1_FLOOR
      // Fine aggregate becomes subpixel in Low/Safe. Reuse the existing
      // middle-frequency sample, preserving the larger epoxy mottling.
      float grain = textureDetail;
    #else
      float grain = texture2D(aggregateMap,p*2.).r - .919;
    #endif
    textureDetail += mottling*.46;
    color *= 1.+1.12*mottling+.95*grain;
    vec2 ray = (p-cameraPosition.xz) / max(.18,cameraPosition.y);
    float blur = .28+.046*length(ray);
    vec2 q = p + textureDetail*.8;
    vec4 roof = carSlice(q+ray*1.19, vec2(.59,1.08), blur+.2, .05);
    vec4 body = carSlice(q+ray*.62, vec2(.73,1.98), blur, .68);
    vec4 tires = carSlice(q+ray*.23, vec2(.69,1.99), blur, .0);
    color = mix(color,roof.rgb,.28*roof.a);
    color = mix(color,body.rgb,.26*body.a);
    color = mix(color,tires.rgb,.36*tires.a);
    // Project the two low beams and fixed rear running lights into the
    // same epoxy reflection. The projector pool follows the welcome fade.
    if (abs(p.x)<3.5) {
      bool front = p.y > -2.35;
      vec2 source = front ? vec2(.63,-.31) : vec2(.74,-4.47);
      vec2 lamp = q+ray*(front ? .82 : 1.22);
      float d = length(vec2(abs(lamp.x),lamp.y)-source);
      float reflection = 1.-smoothstep(.04,blur*1.75,d);
      if (front) {
        vec2 delta = (vec2(abs(p.x),p.y)-vec2(.76,2.18))/vec2(1.14,2.84);
        float pool = max(0.,1.-dot(delta,delta))*smoothstep(-.1,1.,p.y);
        color += vec3(.76,.88,1.)*pearlLamps.x*(.31*reflection+.115*pool*pool);
      } else {
        color += vec3(.16,.005,.008)*pearlLamps.y*reflection;
      }
    }
    vec2 hit = p+ray*2.93;
    float dx = abs(hit.x-clamp(floor(hit.x/6.2+.5),-1.,1.)*6.2);
    float dz = min(abs(hit.y-3.2),min(abs(hit.y+1.),abs(hit.y+5.4)));
    vec2 edge = max(vec2(dx-1.45,dz-.053),0.);
    float dist = length(edge)+textureDetail*.78;
    float line = 1.-smoothstep(.0,blur,dist);
    float glow = 1.-smoothstep(.0,blur*2.9,dist);
    float clear = 1.-max(max(roof.a,body.a),tires.a);
    return color*(1.+.9*textureDetail)+vec3(.84,.9,1.)*(.36*line+.13*glow)*clear;
  }
`

export function epoxy(grain,objects) {
  const map = finish('B1 epoxy and lane markings',1024,1024,(ctx,w,h)=>pavement(ctx,w,h,objects))
  const material = new T.MeshStandardMaterial({map,roughness:.48,metalness:.08})
  material.userData.pearlLamps = new T.Vector2()
  material.onBeforeCompile = shader => {
    shader.uniforms.pearlLamps = {value:material.userData.pearlLamps}
    shader.uniforms.aggregateMap = {value:grain}
    shader.vertexShader = 'varying vec3 garagePoint;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\n garagePoint = (modelMatrix * vec4(transformed,1.)).xyz;')
    if (material.defines.B1_FLOOR) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>',studioLight)
    shader.fragmentShader = reflections + shader.fragmentShader.replace(
      '#include <opaque_fragment>', 'outgoingLight = polish(outgoingLight) * mix(.031,1.,diffuseColor.a);\n #include <opaque_fragment>')
  }
  return material
}

export const panels = ['B1','EXIT   →','B1   ·   RESIDENTS',...names]
export function signs() {
  const map = finish('Garage signage',1024,512,ctx=>{
    ctx.scale(1,.8)
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    for (const [i,name] of panels.entries()) {
      const x=i%2*512, y=Math.floor(i/2)*160
      ctx.fillStyle=i===0 ? '#232b33' : i===1 ? '#185545' : '#18232c'
      ctx.fillRect(x,y,512,160)
      ctx.fillStyle=i===0 ? '#fff0bd' : i>=3 ? '#fde3ab' : '#fff8ea'
      const size=[137,74,45][i] || 105
      ctx.font='bold '+size+'px Arial,sans-serif'
      ctx.fillText(name,x+256,y+84,486)
    }
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,128,160)
  })
  return new T.MeshBasicMaterial({map,vertexColors:true,toneMapped:false})
}
