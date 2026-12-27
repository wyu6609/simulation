import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Reserve the alpha channel in opaque interior pixels for lamps and screens.
// This avoids redrawing the scene to extract highlights. The exterior depth
// is cleared before the room pass, so it never contributes to AO or bloom.
export function markEmitter(material) {
  const prepare = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.toneMapped = false
  material.customProgramCacheKey = () => key + ':emitter'
  material.onBeforeCompile = shader => {
    prepare.call(material,shader)
    // Only linear render targets feed the bloom pass. The direct sRGB
    // path on tiers 0 and 1 must leave opaque screens and lamps opaque.
    if (shader.outputColorSpace !== THREE.LinearSRGBColorSpace) return
    shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, 'gl_FragColor.a = 0.;\n}')
  }
}

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy,0.,1.);
  }`

// Reconstruct eye positions from the existing depth buffer. Store soft
// occlusion in A and the small emissive halo in RGB at half resolution.
const gather = `
  varying vec2 coord;
  uniform sampler2D frame, depth;
  uniform vec2 pixel, focal;
  uniform float nearClip, farClip;
  float distanceAt(vec2 p) {
    // Only level zero exists. Explicit LOD keeps the spiral taps independent
    // of neighboring pixels that already returned at the far-depth cutoff.
    return nearClip / (1.-textureLod(depth,p,0.).r*(1.-nearClip/farClip));
  }
  #ifdef OCCLUSION
  vec3 viewPoint(vec2 p) {
    // Depth is sampled at full-resolution texel centers, even when the
    // gather pass runs at half resolution. Pair that depth with the exact
    // same screen position to avoid false occlusion bands on flat walls.
    ivec2 dimensions = textureSize(depth,0);
    vec2 grid = vec2(dimensions);
    ivec2 texel = clamp(ivec2(floor(p*grid)),ivec2(0),dimensions-ivec2(1));
    vec2 center = (vec2(texel)+.5)/grid;
    float d = nearClip / (1.-texelFetch(depth,texel,0).r*(1.-nearClip/farClip));
    return vec3((2.*center-1.)*d/focal,-d);
  }
  #endif
  vec3 emissive(vec2 p) {
    vec4 c = texture2D(frame,p);
    return min(c.rgb,vec3(2.))*max(0.,1.-c.a*1.5);
  }
  void main() {
    #ifdef OCCLUSION
      vec3 p = viewPoint(coord);
      float d = -p.z;
      vec3 n = normalize(cross(dFdx(p),dFdy(p)));
    #else
      float d = distanceAt(coord);
    #endif
    if (d>25.) {
      gl_FragColor=vec4(0.,0.,0.,1.);
      return;
    }
    // Four diagonally offset taps capture even a thin strip of light.
    vec2 h = pixel*2.5;
    vec3 glow = .25*(emissive(coord-h)+emissive(coord+h)+
      emissive(coord+vec2(h.x,-h.y))+emissive(coord+vec2(-h.x,h.y)));
    float ao=0.;
    #ifdef OCCLUSION
      float radius = min(.036,.042*focal.y/d);
      vec2 axis = vec2(radius*focal.x/focal.y,radius);
      // A six-tap spiral spans small contacts and wider cabinet seams.
      vec2 dir = vec2(.743,.669);
      for (int i=0;i<6;i++) {
        vec2 q = coord+dir*axis*(.22+.15*float(i));
        vec3 delta = viewPoint(q)-p;
        float r2 = dot(delta,delta);
        float angle = max(0.,dot(n,delta)*inversesqrt(r2+.00008)-.18);
        ao += angle*(1.-smoothstep(.0002,.0196,r2));
        dir = mat2(-.737,.676,-.676,-.737)*dir;
      }
    #endif
    gl_FragColor=vec4(glow,1.-min(.34,.133*ao));
  }`

const composite = `
  #include <tonemapping_pars_fragment>
  varying vec2 coord;
  uniform sampler2D frame, depth, effects;
  uniform bool compactBloom;
  uniform vec2 pixel;
  void main() {
    vec4 raw = texture2D(frame,coord);
    vec3 color = raw.rgb;
    if (texture2D(depth,coord).r<1.) {
      vec4 soft = texture2D(effects,coord);
      // Medium on touch devices uses the bilinear reconstruction of a
      // quarter-size glow. No occlusion to filter or four extra full-screen taps.
      if (!compactBloom) {
        vec2 u = vec2(3.7*pixel.x,0.), v = vec2(0.,3.7*pixel.y);
        vec4 blur = (texture2D(effects,coord+u)+texture2D(effects,coord-u)
          +texture2D(effects,coord+v)+texture2D(effects,coord-v))*.25;
        soft = mix(soft,blur,vec4(.62,.62,.62,.25));
      }
      vec3 lit = ACESFilmicToneMapping(max(color,vec3(0.))*soft.a);
      color = mix(color,lit,smoothstep(.0,.45,raw.a));
      color += soft.rgb*.105;
    }
    gl_FragColor = sRGBTransferOETF(vec4(color,1.));
  }`

function screen(material) {
  return new FullScreenQuad(new THREE.ShaderMaterial({
    ...material, vertexShader, depthTest:false, depthWrite:false, toneMapped:false,
  }))
}

export function roomEffects(renderer, touch = false) {
  const size = new THREE.Vector2(), pixel = new THREE.Vector2(), focal = new THREE.Vector2()
  const exposure = .94
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  let target, effects, collect, resolve, high, preset
  let suspended = false

  function releaseHigh() {
    high?.ldr?.dispose()
    high?.smaa?.dispose()
    high?.collect.material.dispose()
    high = null
  }
  function release() {
    releaseHigh()
    target?.dispose()
    effects?.dispose()
    collect?.material.dispose()
    resolve?.material.dispose()
    target = effects = collect = resolve = null
  }

  // A pending upgrade owns just its new programs and tiny placeholder
  // targets. Medium keeps drawing with its existing frame and depth maps.
  function ensureHigh(antialias = true) {
    const next = high ??= {
      collect: screen({uniforms:collect.material.uniforms, fragmentShader:gather, defines:{OCCLUSION:1}}),
      stage: 0,
    }
    if (!antialias || next.ready) return next
    next.ready = import('three/addons/postprocessing/SMAAPass.js').then(({SMAAPass})=>{
      if (high !== next) return
      const smaa = next.smaa = new SMAAPass()
      // Edge flags and blend weights are normalized. Three r180
      // allocates half floats by default, even for LDR input.
      for (const rt of [smaa._edgesRT,smaa._weightsRT]) {
        rt.texture.type = THREE.UnsignedByteType
        rt.depthBuffer = false
      }
      // The weights pass samples only horizontal and vertical edges (.rg).
      // Keep all four blend weights, but skip the two unused edge channels.
      smaa._edgesRT.texture.format = THREE.RGFormat
      smaa.renderToScreen = true
      next.ldr = new THREE.WebGLRenderTarget(1,1,{depthBuffer:false})
    }, () => {
      // A failed optional chunk must not interrupt the live Medium view.
      // Manual High still has AO and bloom.
      next.unavailable = true
    })
    return next
  }

  function prepareHigh() {
    if (suspended || !target || preset.smaa) return true
    const next = ensureHigh()
    if (next.unavailable) return false
    if (next.stage === 5) return true
    const smaa = next.smaa
    if (next.stage >= 2 && !smaa) return false
    let quad
    switch (next.stage) {
      case 0: quad = next.collect; break
      case 1: quad = resolve; break
      case 2: quad = smaa._fsQuad; quad.material = smaa._materialEdges; break
      case 3: quad = smaa._fsQuad; quad.material = smaa._materialWeights; break
      case 4: quad = smaa._fsQuad; quad.material = smaa._materialBlend; break
    }
    // Three keys programs by the active output color space. Only the
    // final blend targets the canvas. Compile without any hidden draws.
    const previous = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(next.stage === 4 ? null : effects)
      next.camera ??= new THREE.OrthographicCamera()
      renderer.compile(quad._mesh, next.camera)
      next.stage++
    } finally {
      renderer.setRenderTarget(previous)
    }
    // Leave a tick for the final link to complete before activating it.
    return false
  }

  function configure(next) {
    preset = next
    if (suspended || !next.post) return release()
    if (!target) {
      target = new THREE.WebGLRenderTarget(1,1,{
        type:THREE.HalfFloatType, depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
      })
      effects = new THREE.WebGLRenderTarget(1,1,{depthBuffer:false})
      const uniforms = {
        frame:{value:target.texture}, depth:{value:target.depthTexture},
        pixel:{value:pixel}, focal:{value:focal}, nearClip:{value:0}, farClip:{value:0},
        effects:{value:effects.texture},toneMappingExposure:{value:exposure},compactBloom:{value:false},
      }
      collect = screen({uniforms,fragmentShader:gather})
      resolve = screen({uniforms,fragmentShader:composite})
    }
    if (next.ao || next.smaa) ensureHigh(next.smaa)
    else releaseHigh()
  }
  function draw(camera,render) {
    // Rebuild the active preset on the first frame back from B1.
    suspended = false
    if (!target && preset?.post) configure(preset)
    if (!target) return render(camera)
    renderer.getDrawingBufferSize(size)
    const {x:w,y:h} = size
    if (target.width!==w || target.height!==h) {
      target.setSize(w,h)
      pixel.set(1/w,1/h)
    }
    const compact = touch && !preset.ao
    const divisor = compact ? 4 : 2
    const ew = Math.ceil(w/divisor), eh = Math.ceil(h/divisor)
    if (effects.width !== ew || effects.height !== eh) effects.setSize(ew,eh)
    collect.material.uniforms.compactBloom.value = compact
    const active = preset.smaa ? high : null
    const smaa = active?.smaa, ldr = active?.ldr
    if (smaa && (ldr.width!==w || ldr.height!==h)) {
      ldr.setSize(w,h)
      smaa.setSize(w,h)
    }
    focal.set(camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5])
    const u = collect.material.uniforms
    u.nearClip.value = camera.near
    u.farClip.value = camera.far
    try {
      renderer.setRenderTarget(target)
      render(camera)
      renderer.setRenderTarget(effects)
      if (preset.ao) high.collect.render(renderer)
      else collect.render(renderer)
      renderer.setRenderTarget(ldr || null)
      resolve.render(renderer)
      if (smaa) smaa.render(renderer,null,ldr)
    } finally {
      renderer.setRenderTarget(null)
    }
  }
  function bytes() {
    if (!target) return 0
    // HDR + depth plus optional LDR (4), RG edges (2) and RGBA weights (4).
    return target.width*target.height*(12+(preset.smaa && high?.smaa ? 10 : 0)) + effects.width*effects.height*4
  }
  return {configure,draw,bytes,prepareHigh,dispose() { suspended = true; release() },ready:()=>high?.ready,get level(){return preset}}
}
