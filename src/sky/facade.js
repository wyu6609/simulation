import * as THREE from 'three'

// All radiance is scene-linear until the fitted ACES curve. The same shader
// renders into the linear river capture and directly to an sRGB framebuffer.
const lighting = `
  uniform vec3 phase;
  uniform float fog, gloom, rain;
  vec3 aces(vec3 x) {
    x = max(x, vec3(0.));
    return clamp((x * (2.51*x + .03)) / (x * (2.43*x + .59) + .14), 0., 1.);
  }
`

export function facadeMaterial(sky) {
  return new THREE.ShaderMaterial({
    uniforms: sky,
    toneMapped: false,
    vertexShader: `
      attribute vec4 building;
      varying vec3 world;
      varying float elevation;
      flat varying vec3 wall;
      varying vec2 coord;
      flat varying vec4 info;
      void main() {
        vec4 p = vec4(position, 1.);
        vec3 n = normal;
        info = building;
        #ifdef USE_INSTANCING
          vec3 size = vec3(length(instanceMatrix[0].xyz),
                           length(instanceMatrix[1].xyz),
                           length(instanceMatrix[2].xyz));
          // Box UVs run along Z on +/-X walls and along X on +/-Z walls.
          info.zw = vec2(mix(size.x, size.z, abs(n.x)), size.y);
          n = mat3(instanceMatrix) * (n / (size * size));
          p = instanceMatrix * p;
        #endif
        elevation = p.y; // The district group's origin is at river level.
        world = (modelMatrix * p).xyz;
        wall = normalize(mat3(modelMatrix) * n);
        coord = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }
    `,
    fragmentShader: `
      ${lighting}
      varying vec3 world;
      varying float elevation;
      flat varying vec3 wall;
      varying vec2 coord;
      flat varying vec4 info;
      uniform vec3 mist;
      uniform float tier;

      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      // Integral of a repeating pulse. Box-filter each row and mullion over
      // the actual pixel footprint, including when several panes fit a pixel.
      vec2 pulseArea(vec2 x, vec2 duty) {
        return floor(x) * duty + min(fract(x), duty);
      }
      vec2 grid(vec2 p, vec2 duty, vec2 footprint) {
        vec2 lo = p - .5 * (1. - duty + footprint);
        return (pulseArea(lo + footprint, duty) - pulseArea(lo, duty)) / footprint;
      }

      // Neighbouring panes share a tenant. Office suites stretch across
      // several bays while apartment windows light up independently.
      vec3 room(vec2 cell, float seed, float occupancy, float cool) {
        float level = hash(vec2(cell.y, seed));
        vec2 id = cell + vec2(seed, seed * .47);
        float on = hash(id);
        float intensity = smoothstep(1. - occupancy, 1.07 - occupancy, on + .28*(level-.5));
        float blind = hash(id + 31.6);
        vec3 amber = mix(vec3(1.,.31,.065), vec3(1.,.68,.33), level);
        vec3 white = mix(vec3(.44,.72,1.), vec3(.94,1.,.92), blind);
        return mix(amber, white, smoothstep(.86, 1.06, cool + .65*level + .35*blind))
          * intensity * (.21 + blind*blind*1.9);
      }

      void main() {
        vec3 N = wall;
        vec3 V = normalize(cameraPosition - world);
        float distanceM = length(cameraPosition.xz - world.xz);
        float height = max(0., elevation);
        float style = info.x;
        float seed = info.y;
        float age = hash(vec2(seed, 7.));
        float aspect = hash(vec2(seed, 19.));
        float landmark = float(style == 4.);
        float glass = float(style == 1. || style == 4.);
        float stone = float(style == 2. || style == 3.);
        float roughness = mix(.22 + age*.28, .73, stone) - .125*landmark;
        float aboveStreet = smoothstep(0., 135., height);
        float exposure = (.48 + .52*aboveStreet) * (.81 + .38*aspect);
        float lambert = max(dot(N, vec3(-.54,.67,.51)), 0.);
        vec3 sun = vec3(.52,.48,.4) * phase.x + vec3(.062,.032,.024) * phase.y;
        vec3 ambient = vec3(.24,.34,.46)*phase.x + vec3(.041,.076,.144)*phase.y
                     + vec3(.015,.025,.055)*phase.z;
        // High cloud softens direct light. Keep the warm western exposure
        // on the upper storeys, even when the sun itself is behind cloud.
        float west = max(0.,dot(N, vec3(-.57,.32,.755)));
        vec3 irradiance = ambient + sun*lambert*(1.-.77*gloom);
        irradiance += vec3(.37,.31,.21) * west * aboveStreet *
          (phase.y + .47*phase.x*gloom)*(1.-rain);
        vec3 base = mix(vec3(.14,.2,.26), vec3(.31,.35,.4), age);
        if (stone > .5) base = style == 2. ? vec3(.63,.52,.38) : vec3(.38,.205,.144);
        if (style >= 5.) base = vec3(.1 + .2*(style-5.));
        vec3 radiance = base * irradiance * exposure;

        // Compute derivatives before diverging across roof and wall pixels.
        vec2 pitch = vec2(mix(3.4, 2.05, glass), mix(3.16, 4.12, glass));
        vec2 count = max(vec2(1.), floor(info.zw / pitch + .5));
        vec2 p = coord * count;
        vec2 fw = max(vec2(.002), fwidth(p));
        if (style >= 9.) {
          vec3 crown = style == 9. ? vec3(1.,.41,.08) :
            (style == 10. ? vec3(.62,.86,1.) : vec3(.09,.95,.77));
          radiance = crown * (.4*phase.x + 2.2*(phase.y + phase.z));
        } else if (style < 5. && abs(N.y) < .75 && style != 4. &&
                   (tier < .5 || (tier < 1.5 && distanceM > 1700.))) {
          // At small pixel budgets retain slab bands and one room sample.
          // Keep the full curtain wall for One WTC and its crown.
          vec2 pane = grid(p,mix(vec2(.59,.57),vec2(.9,.73),glass),fw);
          float aperture = pane.x*pane.y;
          vec3 reflected = ambient * mix(vec3(.12,.16,.19),vec3(.31,.43,.54),glass);
          radiance = mix(radiance, reflected*exposure, aperture);
          vec2 slab = grid(p*vec2(.25,.33),vec2(.9,.88),fw*vec2(.25,.33));
          radiance *= .69+.38*slab.x*slab.y;
          if (phase.y+phase.z > .01) {
            vec3 lamps = room(floor(p*vec2(.5,1.)),seed,.18+.25*age,.17+.15*glass);
            radiance += lamps*aperture*(.85*phase.y+phase.z)*.52;
          }
        } else if (style < 5. && abs(N.y) < .75) {
          float face = seed + floor(dot(N.xz, vec2(4.,7.)) + .5)*.37;
          vec2 duty = mix(vec2(.68,.62), vec2(.92,.74), glass) - stone*vec2(.13,.07);
          vec2 pane = grid(p, duty, fw);
          vec2 trim = grid(p, duty + vec2(.075,.09), fw);
          float aperture = pane.x*pane.y;

          // Schlick reflection off tinted low-e glass. Vertical bands catch
          // alternating open sky and the shadows of neighbouring buildings.
          vec3 R = reflect(-V, N);
          float grazing = 1. - max(0., dot(N,V));
          float fresnel = mix(.055 + .14*glass + .14*landmark, 1.-roughness,
                              grazing*grazing*grazing*grazing*grazing);
          vec3 horizon = vec3(.8,.94,1.12)*phase.x + vec3(.35,.52,.81)*phase.y
                       + vec3(.08,.14,.28)*phase.z;
          float skyline = hash(vec2(floor(p.x*.34), face));
          float openSky = smoothstep(.02, .38, R.y + .11*skyline + .09*aboveStreet);
          float highlight = .18 + .82*pow(max(0.,dot(R, vec3(-.5,.24,.832))), 5.);
          vec3 reflection = horizon * fresnel * (.28 + .72*openSky)
                          * (highlight + .18*landmark) * (1.-.52*gloom);
          float slope = smoothstep(.16,.97,coord.y);
          float glint = pow(max(0.,dot(R,vec3(-.43,.10,.897))),14.);
          vec3 halo = vec3(1.,.83,.58)*phase.y + vec3(.85,.81,.724)*phase.x;
          reflection += halo * glint * (.06+.22*glass) * (.3+.7*slope) * (1.-.74*rain);
          reflection *= (.73+.32*slope+.24*skyline);
          vec3 darkPane = ambient * vec3(.097,.15,.206) + reflection;
          float fins = grid(p * .25, vec2(.90), fw * .25).x;
          float streaks = (skyline - .5) * (.14 + .19*stone);
          radiance *= (1. + streaks) * (.47 + .53*fins);
          radiance *= 1. - .48*(trim.x*trim.y - aperture);
          radiance = mix(radiance, darkPane * exposure, aperture);
          // Continuous fins, slab bands and corner caps outlive the tiny
          // panes in the distance and outline the eight WTC facets.
          float corner = 1.-smoothstep(.0,max(.018,fw.x/count.x),min(coord.x,1.-coord.x));
          float course = grid(p*vec2(.2,.17),vec2(.964,.953),fw*vec2(.2,.17)).y;
          radiance += irradiance * (.04+.105*glass) * (corner+.38*(1.-course));
          radiance *= .77 + .23*mix(fins,course,age);
          radiance *= .66 + .34*smoothstep(0., .055, coord.y);

          // Blend neighbouring suites across pixel boundaries. Wider blinds
          // and slab shadows remain visible when the panes are subpixel.
          float bays = mix(1.3, 2. + floor(aspect*4.), glass);
          vec2 suite = vec2(p.x / bays, p.y) - .5;
          vec2 id = floor(suite);
          vec2 radius = clamp(.5*fw/vec2(bays,1.), .01, .5);
          vec2 t = smoothstep(.5-radius, .5+radius, fract(suite));
          float occupied = .18 + .25*age + .095*glass + .04*landmark;
          float cool = .17 + .15*glass + .33*landmark;
          // Keep the same silhouette and filtered mullions. Resolve a
          // single tenant on distant subpixel blocks, two at mid range,
          // and all four adjacent rooms on landmarks and nearer towers.
          vec3 lamps;
          #ifdef USE_INSTANCING
            if ((tier<2.5 && fw.y>.5) || (distanceM>2150. && fw.y>.65)) {
              lamps = room(floor(suite+.5),face,occupied,cool);
            } else if (distanceM>1780. && fw.y>.48) {
              vec2 baseCell = vec2(floor(suite.x+.5),id.y);
              lamps = mix(room(baseCell,face,occupied,cool),room(baseCell+vec2(0.,1.),face,occupied,cool),t.y);
            } else
          #endif
          {
            lamps = mix(
              mix(room(id,face,occupied,cool), room(id+vec2(1.,0.),face,occupied,cool), t.x),
              mix(room(id+vec2(0.,1.),face,occupied,cool), room(id+1.,face,occupied,cool), t.x), t.y);
          }
          float blinds = grid(p*vec2(3.,1.), vec2(.73,.23), fw*vec2(3.,1.)).x;
          float ceiling = grid(p-vec2(0.,.18), vec2(.9,.19), fw).y;
          float light = (.024*phase.x + .85*phase.y + phase.z) * (.62 + .38*blinds);
          // Angled curtain walls transmit less of the office lighting.
          // Vary the vertical fins' shadow by orientation, not by instance.
          float transmission = mix(1., .29 + .68*lambert + .20*N.z, glass);
          radiance += lamps * (aperture + .32*ceiling*pane.x) * light
                    * (.65 + .24*landmark) * transmission;
          radiance *= 1. - glass * .37 * smoothstep(.15, .62, N.x);
        }
        radiance += vec3(.12,.047,.013) * exp(-height*.056) * (phase.y + phase.z);
        vec3 haze = vec3(.61,.69,.76)*phase.x + vec3(.125,.14,.275)*phase.y
                  + vec3(.025,.035,.087)*phase.z;
        float depth = smoothstep(1180.,3120.,distanceM);
        float street = .038*(1.-smoothstep(0.,110.,height))*depth;
        float air = .016 + .36*depth + street + gloom*(.018+.115*depth);
        haze = mix(haze,vec3(.72,.67,.63),phase.x*gloom*.52);
        vec3 color = mix(aces(radiance), haze, air);
        color = mix(color, sRGBTransferEOTF(vec4(mist,1.)).rgb, fog*(.7 + .27*depth));
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }
    `,
  })
}

export function cityLights(sky, lights) {
  const geometry = new THREE.BufferGeometry()
  const positions = [], lamps = []
  for (const [x, y, z, kind, size] of lights) {
    positions.push(x, y, z)
    lamps.push(kind, size)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamps, 2))
  const material = new THREE.ShaderMaterial({
    uniforms: sky,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      uniform vec2 resolution;
      uniform float time;
      attribute vec2 lamp;
      varying vec3 tint;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_PointSize = max(2., lamp.y * .5 * resolution.y * projectionMatrix[1][1] / gl_Position.w);
        tint = vec3(1.,.36,.064);
        if (lamp.x == 1.) tint = vec3(.58,.84,1.);
        if (lamp.x == 2.) {
          float blink = fract(time*.68 + position.x*.017);
          tint = vec3(1.,.025,.005) * smoothstep(.72,.94,blink);
        }
        if (lamp.x == 3.) tint = vec3(.06,1.,.73);
      }
    `,
    fragmentShader: `
      ${lighting}
      varying vec3 tint;
      void main() {
        vec2 p = 2.*gl_PointCoord - 1.;
        float r2 = dot(p,p);
        float glow = .27*exp(-4.5*r2) + .94*exp(-58.*r2);
        float alpha = glow * (.05*phase.x + phase.y + phase.z) * (1.-fog);
        gl_FragColor = vec4(aces(tint*1.4), alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  return new THREE.Points(geometry, material)
}
