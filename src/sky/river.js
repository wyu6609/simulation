import * as THREE from 'three'

// A reflected eye just below the waterline sees the piers and every
// illuminated window. There's no need to redraw the static city for each
// ripple. Re-expose only as the weather or solar weights actually change.
export function riverCapture(city, sky, river, mobile) {
  const width = mobile ? 1024 : 2048, height = Math.round(width / 6)
  const target = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  })
  target.texture.colorSpace = THREE.SRGBColorSpace
  const camera = new THREE.PerspectiveCamera()
  const near = 300
  camera.position.set(0, 2 * river - 1.62, 0)
  camera.projectionMatrix.makePerspective(-near*1.7, near*1.7, near*.53, near*.02, near, 8200)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  const matrix = new THREE.Matrix4()
  camera.updateMatrixWorld()
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const last = new THREE.Vector4(-1, -1, -1, -1)
  const clear = new THREE.Color()
  let previousTier
  function refresh(renderer) {
    const { x, z } = sky.phase.value
    const fog = sky.fog.value, gloom = sky.gloom.value
    const tier = sky.tier?.value ?? 3
    if (tier === previousTier && Math.max(Math.abs(last.x - x), Math.abs(last.y - z), Math.abs(last.z - fog),
      Math.abs(last.w - gloom)) < .034) return
    const previous = renderer.getRenderTarget()
    const alpha = renderer.getClearAlpha()
    const shadow = renderer.shadowMap.needsUpdate
    renderer.getClearColor(clear)
    try {
      // Keep the projection and texture identity. Only the cached
      // reflection loses a mip level on low-memory devices.
      const size = tier===0 ? 512 : width
      target.setSize(size,Math.round(size/6))
      sky.resolution.value.set(target.width,target.height)
      renderer.shadowMap.needsUpdate = false
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(target)
      renderer.render(city, camera)
      previousTier = tier
      last.set(x, z, fog, gloom)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.setClearColor(clear, alpha)
      renderer.shadowMap.needsUpdate = shadow
      renderer.getDrawingBufferSize(sky.resolution.value)
    }
  }
  function dispose() {
    // The same object is used again after B1. Force the first capture
    // even when the sun and weather have not changed since departure.
    previousTier = undefined
    target.dispose()
  }
  return { texture: target.texture, matrix, refresh, dispose }
}

export function hudson(capture, sky, river) {
  // The river is one quad. Calculate its uniform weather light and
  // homogeneous projection at the four corners, dividing only per pixel.
  const waterLight = `
    varying vec3 point, projected;
    flat varying vec3 base, horizon, haze;
    flat varying float rough, sunX;
    uniform vec3 phase;
    uniform float rain, gloom;
  `
  const material = new THREE.ShaderMaterial({
    uniforms: { ...sky, reflected: { value: capture.texture }, projector: { value: capture.matrix } },
    vertexShader: `
      #include <colorspace_pars_fragment>
      ${waterLight}
      uniform mat4 projector;
      uniform float windSpeed, bearing;
      uniform vec3 mist;
      void main() {
        point = (modelMatrix * vec4(position,1.)).xyz;
        projected = (projector * vec4(point,1.)).xyw;
        sunX = sin(bearing);
        rough = min(1.,windSpeed*.075 + .55*rain);
        haze = sRGBTransferEOTF(vec4(mist,1.)).rgb;
        base = vec3(.053,.128,.174)*phase.x + vec3(.053,.059,.098)*phase.y
                  + vec3(.002,.009,.032)*phase.z;
        horizon = mix(vec3(.47,.68,.85),vec3(.72,.47,.5),phase.y);
        horizon = mix(horizon,vec3(.047,.077,.17),phase.z);
        // Grey daylight reflected by a low cloud ceiling desaturates
        // the water, while a passing squall darkens the open channel.
        base = mix(base,vec3(.185,.206,.219),gloom*phase.x*(1.-.68*rain));
        horizon = mix(horizon,vec3(.71,.73,.74),gloom*phase.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
      }
    `,
    fragmentShader: `
      ${waterLight}
      uniform sampler2D reflected, noiseMap;
      uniform float time, drift, fog, tier;
      void main() {
        vec3 ray = normalize(point - cameraPosition);
        // Overlapping gravity waves and short wind-streaked capillaries.
        vec2 p = vec2(point.x,point.z*1.6);
        vec2 flow = vec2(drift*2.,time*.00092);
        vec2 swell = texture2D(noiseMap, p*.00022 - flow*.53).rg - .5;
        vec2 chop = texture2D(noiseMap, p*.00096 + flow).gr - .5;
        vec2 detail = texture2D(noiseMap, p*vec2(.0024,.0068) - flow*2. + swell*.02).rg - .5;
        vec2 slope = (swell*.23 + chop*.68 + detail*.88) * (.71+rough*.9);
        slope.y += .08*sin(dot(p,vec2(.046,.13))+time*.82);
        vec2 uv = .5 + .5*projected.xy/max(.01,projected.z);
        float edge = 1. - smoothstep(.41,.5,abs(uv.x-.5));
        float nearWater = smoothstep(.08,.7,-ray.y);
        vec2 sampleUV = uv + slope * vec2(.007,.165+nearWater*.45);
        float facing = max(0.,1.+ray.y+.16*slope.y);
        float fresnel = facing*facing*facing*facing;
        vec3 water = mix(base,horizon,.19*fresnel);
        // Leave the ripples and surface lighting intact outside the
        // projected city. Explicit LOD makes conditional reads safe and
        // keeps choppy wave derivatives from blurring entire towers.
        float visible = edge * (1.-smoothstep(.88,1.,sampleUV.y)) * (1.-.9*fog);
        if (visible > 0.) {
          vec4 city = textureLod(reflected, clamp(sampleUV,0.,1.), max(0.,.52+rough+nearWater-(tier<.5?1.:0.)));
          water = mix(water,city.rgb,visible*city.a*(.21+.43*fresnel+.14*phase.z));
        }
        // The second tap stretches highlights only in the distance.
        if (tier > .5 && edge > 0. && nearWater < 1.) {
          vec4 trail = textureLod(reflected, vec2(sampleUV.x,.15+.31*abs(slope.y)), 1.5+rough);
          float shine = max(0.,max(trail.r,trail.b)-.11);
          water += trail.rgb * shine * edge * (1.-nearWater) * (.46+1.1*phase.z)
                 * smoothstep(-.13,.37,slope.y)*(1.-gloom*.84);
        }
        water *= max(.46,1.+.34*slope.y+.21*detail.y);
        float crest = max(0.,detail.y+slope.y*.51);
        water += vec3(.82,.89,.93) * smoothstep(.43,.71,crest) * (.11*phase.x+.039*phase.y);
        water += vec3(.74,.53,.31)*phase.y*fresnel*.21*(1.-gloom*.63);
        // Raised rain roughness scatters shore light over many short crests.
        water += (.007+.02*rain)*smoothstep(.35,.60,detail.x+chop.y*.45);
        water += .015*vec3(.25,.74,1.)*phase.z*(1.-nearWater);
        // Shore contact follows the promenade, playground and both
        // reaches of the pier, including its rounded outer corners.
        vec2 bank = vec2(point.x,-point.z);
        if (bank.y < 220.) {
          float shore = min(bank.y-132.,length(max(vec2(0.),bank-vec2(-43.,208.))));
          float play = length(max(vec2(0.),abs(bank-vec2(-23.,141.5))-vec2(10.,9.5)));
          float deck = length(max(vec2(0.),abs(bank-vec2(0.,170.))-vec2(13.,38.)));
          vec2 outer = max(vec2(0.),abs(bank-vec2(28.,196.5))-vec2(22.,5.5));
          float pier = min(deck,length(outer)-6.);
          float slip = length(max(vec2(0.),abs(bank-vec2(59.,155.))-vec2(25.,5.)));
          float ramp = length(max(vec2(0.),abs(bank-vec2(41.,141.))-vec2(5.,9.)));
          pier = min(pier,min(slip,ramp));
          float shoreDist = min(min(shore,play),pier);
          water *= .52+.48*smoothstep(.1,5.5,shoreDist+.85*detail.y);
          float lights = pow(max(0.,cos(bank.y*.3927-.8+detail.x)),6.);
          water += vec3(.14,.061,.013)*phase.z*lights*(1.-smoothstep(0.,9.,pier))
                 * smoothstep(.04,.34,crest+.2*detail.x);
        }
        float sun = abs(ray.x - sunX + slope.x*.13);
        water += vec3(1.,.81,.57)*exp(-sun*18.)*smoothstep(.18,.5,slope.y)
               * (.05+.65*phase.y)*(1.-gloom);
        water = mix(water,haze, (.066*gloom+fog*.77)*(1.-nearWater*.8));
        gl_FragColor = vec4(water,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const water = new THREE.Mesh(new THREE.PlaneGeometry(15800, 1800), material)
  water.name = 'Hudson River'
  water.position.set(0,river,-350)
  water.rotation.x = -Math.PI / 2
  water.renderOrder = 1
  return water
}
