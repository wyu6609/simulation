import * as THREE from 'three'

// Use a stable prefix of each seeded population. Renormalizing its
// ranks preserves the weather API's intensity curve across preset changes.
const population = [.25, .5, .8, 1]

// One instanced draw for both windows. Each pair contains a drop and a
// flake, so a weather transition can fade the two populations independently.
export function createPrecipitation(scene, compact) {
  const count = compact ? 880 : 1600
  const seeds = new Float32Array(count * 2 * 4)
  let seed = 3751
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < count * 2; i++) {
    const rank = (Math.floor(i / 2) + 0.5) / count
    seeds.set([random(), random(), random(), i % 2 ? rank : -rank], i * 4)
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  // Preserve the seeded pairs (and their blend order) during a crossfade.
  // For a single weather type, pack just that half into the same GPU buffer.
  // The layout changes only when the forecast changes, never per ripple.
  const particles = new THREE.InstancedBufferAttribute(new Float32Array(seeds.length), 4)
  geometry.setAttribute('particle', particles)
  let layout
  function select(type) {
    if (type === layout) return
    layout = type
    if (type === 'mixed') {
      particles.array.set(seeds)
    } else {
      const offset = type === 'rain' ? 0 : 4
      for (let i = 0; i < count; i++) {
        for (let j = 0; j < 4; j++) particles.array[i * 4 + j] = seeds[i * 8 + offset + j]
      }
    }
    particles.needsUpdate = true
  }

  const uniforms = {
    time: { value: 0 },
    drift: { value: 0 },
    wind: { value: 0 },
    rankScale: { value: 1 },
    density: { value: new THREE.Vector2() },
    light: { value: new THREE.Vector3() },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 particle;
      uniform float time, drift, wind, rankScale;
      uniform vec2 density;
      uniform vec3 light;
      varying vec4 tint;
      varying vec2 corner;
      varying float flake;
      void main() {
        flake = step(0., particle.w);
        float begin = abs(particle.w) * .86 * rankScale;
        float amount = mix(density.x, density.y, flake);
        if (amount <= begin) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        float alpha = smoothstep(begin, begin + .14, amount);
        float size = fract(37.1 * particle.x + 9.7 * particle.y);
        float phase = 6.283 * particle.z + time * (.92 + .53 * size);
        float fall = mix(6.1 + 3.2 * size, .55 + .78 * size, flake);
        float carry = mix(.58, .34, flake) * (.78 + .32 * size);

        // Widen the volume with distance. World Z stays behind the glass
        // at zero, even while looking obliquely along the window frames.
        float depth = .8 + 24. * particle.z * (.45 + .55 * particle.z);
        vec2 span = vec2(17. + 3.7 * depth, min(40., 8. + 1.86 * depth));
        vec2 travel = vec2(drift * carry, -time * fall);
        travel.x += flake * .24 * sin(phase);
        vec2 cell = fract(particle.xy + travel / span) - .5;
        vec2 xy = vec2(1.775, 1.425) + span * cell;
        alpha *= 1. - smoothstep(.39, .5, max(abs(cell.x), abs(cell.y)));
        alpha *= 1. - .5 * smoothstep(5., 25., depth);

        // Keep distant flecks legible without oversizing nearby particles.
        vec4 center = modelViewMatrix * vec4(xy, -depth, 1.);
        float unit = .0029 * max(.1, -center.z) / projectionMatrix[1][1];
        corner = position.xy;
        if (flake > .5) {
          float width = clamp(.014 + .036 * size, 1.4 * unit, 5.5 * unit);
          center.xy += corner * width;
          vec3 color = light.x * vec3(.90, .96, 1.) + light.y * vec3(1., .90, .86)
            + light.z * vec3(.65, .80, 1.);
          tint = vec4(color, alpha * (.63 + .27 * size + .08 * sin(phase * 2.)));
        } else {
          // Project the world-space velocity to orient the streaks, even
          // when looking up, down or sideways through the bedroom window.
          vec3 speed = mat3(modelViewMatrix) * vec3(wind * carry, -fall, 0.);
          vec2 dir = normalize(speed.xy + center.xy * speed.z / max(.1, -center.z));
          float width = clamp(.008 + .009 * size, .9 * unit, 1.7 * unit);
          float streak = clamp(.10 + .10 * size, 5. * unit, 23. * unit);
          center.xy += vec2(-dir.y, dir.x) * corner.x * width - dir * corner.y * streak;
          vec3 color = light.x * vec3(.58, .79, 1.) + light.y * vec3(.87, .79, .88)
            + light.z * vec3(.36, .56, .85);
          tint = vec4(color, alpha * (.38 + .29 * size));
        }
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      varying vec4 tint;
      varying vec2 corner;
      varying float flake;
      void main() {
        vec4 ink = tint;
        if (flake > .5) {
          vec2 tile = abs(floor(corner * 5. + .5));
          if (min(tile.x, tile.y) > 0. && max(tile.x, tile.y) > 1.) discard;
          if (corner.y < -.1) ink.rgb *= vec3(.69, .78, .94);
        } else {
          // A bright leading pixel with a stepped, translucent trailing edge.
          ink.a *= 1. - .18 * floor((corner.y + .5) * 4.);
        }
        gl_FragColor = ink;
        #include <colorspace_fragment>
      }
    `,
  })
  const field = new THREE.Mesh(geometry, material)
  field.name = 'Precipitation'
  field.visible = false
  // Instances are placed in the vertex shader, not at the unit quad.
  // Cover the maximum 109 x 40 m span and 24 m depth of the weather field.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(1.775,1.425,-12.8),61)
  field.renderOrder = -1
  field.raycast = () => {}
  scene.add(field)

  let previous = 0
  return function update(time, { rain, snow, wind, day, dusk, night }) {
    const peak = Math.max(rain, snow)
    if (peak < 0.001) {
      field.visible = false
      return
    }
    // Integrate wind so a change in direction never relocates the field.
    const breeze = wind / (1 + 0.1 * Math.abs(wind))
    if (field.visible) uniforms.drift.value += (time - previous) * breeze
    previous = time
    // Preserve wind displacement while the room hides both windows.
    field.visible = true
    if (!scene.visible) return
    const budget = Math.round(count * (scene.userData.constrained ? .16 : population[scene.userData.tier ?? 3]))
    uniforms.rankScale.value = count / budget
    uniforms.time.value = time
    uniforms.wind.value = breeze
    uniforms.light.value.set(day, dusk, night)
    const density = uniforms.density.value.set(Math.sqrt(rain), Math.sqrt(snow))
    // The shader rejects a particle until density exceeds rank * .86.
    const first = 0.5 / budget * 0.86
    select(density.y < first ? 'rain' : density.x < first ? 'snow' : 'mixed')
    const active = Math.ceil(budget * Math.min(1, Math.sqrt(peak) / 0.86))
    geometry.instanceCount = layout === 'mixed' ? active * 2 : active
  }
}
