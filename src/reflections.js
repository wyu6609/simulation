import * as THREE from 'three'

// A small HDR radiance probe of this room. Only the large surfaces that
// read at polished-metal roughness are needed. Its separate scene cannot
// recurse into the mirrors, portfolio iframe or Hudson reflection camera.
export function apartmentProbe(scene,renderer,fixtures) {
  const room = new THREE.Scene()
  const cube = new THREE.BoxGeometry()
  function panel(color,x,y,z,w,h,d) {
    const mat = new THREE.MeshBasicMaterial({color, toneMapped:false})
    const mesh = new THREE.Mesh(cube,mat)
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    room.add(mesh)
    return mat.color
  }
  room.background = new THREE.Color(0x766856)
  panel(0x968579,0,1.48,7.6,7,3,.05)
  panel(0xb7aaa0,0,2.9,3.8,7,.05,7.6)
  panel(0x77573d,0,0,3.8,7,.04,7.6)
  for (const x of [-3.4,3.4]) panel(0xb7a69c,x,1.4,3.8,.08,2.9,7.6)
  const window = panel(0xffffff,0,1.5,0,7,2.8,.02)
  for (const x of [-2.5,-1.1,.42,1.6,2.63]) panel(0x241e22,x,1.48,.1,.074,2.92,.085)
  panel(0x24212b,0,.79,.62,2.2,.12,.8)
  panel(0x45586e,-.25,1.2,.45,1.38,.62,.12)
  panel(0x6b645c,0,.48,5.28,2.76,.93,.9)
  panel(0xc3b6a3,.48,1.97,7.26,5.6,.8,.46)
  panel(0x302834,.5,1.8,6.97,.93,.5,.06)
  panel(0x6b6971,-2.82,1.04,7.2,1.02,2,.82)
  const lamp = panel(0xffdc92,-3.1,1.59,4.91,.48,.46,.48)
  const ceiling = panel(0xfff2dd,0,2.75,5.8,1.7,.08,.45)
  let generator
  const position = new THREE.Vector3(0,1.45,4.1)
  let target, lastSun = -1, revision = -1
  function update(weather,level) {
    const daylight = weather.day*(1-.52*weather.clouds)+.4*weather.dusk
    scene.environmentIntensity = .19 + daylight*.13
    // Medium retains its filtered probe and varies intensity only. High
    // refreshes on a substantial weather change or a light switch.
    if (level === 'low' || level === 'ultra-low') {
      if (target) update.release()
      return
    }
    if (target && (level==='medium' ||
        (revision===fixtures.revision && Math.abs(daylight-lastSun)<.2))) return
    revision = fixtures.revision
    lastSun = daylight
    window.set(0xb8dcff).multiplyScalar(.18+daylight*3.9)
    ceiling.set(0xfff2dd).multiplyScalar(fixtures.isOn('kitchen') ? 6 : .36)
    lamp.set(0xffc875).multiplyScalar(fixtures.isOn('reading') ? 3.1 : .16)
    const shadow = renderer.shadowMap.needsUpdate
    try {
      renderer.shadowMap.needsUpdate = false
      generator ??= new THREE.PMREMGenerator(renderer)
      const next = generator.fromScene(room,0,.08,14,{size:64,position})
      next.texture.name = 'Apartment gloss probe'
      scene.environment = next.texture
      target?.dispose()
      target = next
    } finally {
      renderer.shadowMap.needsUpdate = shadow
      // Medium samples the filtered cube until the room is released.
      // Free the intermediate blur targets once the probe has been baked.
      if (level === 'medium') {
        generator?.dispose()
        generator = null
      }
    }
  }
  update.release = () => {
    generator?.dispose()
    generator = null
    target?.dispose()
    target = scene.environment = null
  }
  update.dispose = () => {
    update.release()
    cube.dispose()
    for (const panel of room.children) panel.material.dispose()
  }
  return update
}
