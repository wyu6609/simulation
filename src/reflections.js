import * as THREE from 'three'

// A small HDR radiance probe of this room. Only the large surfaces that
// read at polished-metal roughness are needed. Its separate scene cannot
// recurse into the mirrors, portfolio iframe or Hudson reflection camera.
function createProbeRoom() {
  const room = new THREE.Scene()
  const panels = []
  function panel(color,x,y,z,w,h,d) {
    return panels.push({color,x,y,z,w,h,d})-1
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
  // The six cubemap cameras see the same small set of opaque boxes. Submit
  // one batch per face, changing just three colors on the next probe bake.
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({toneMapped:false}),panels.length)
  const matrix = new THREE.Matrix4(), tint = new THREE.Color()
  for (let i=0;i<panels.length;i++) {
    const {color,x,y,z,w,h,d} = panels[i]
    mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z))
    mesh.setColorAt(i,tint.set(color))
  }
  room.add(mesh)
  return {room,mesh,tint,window,lamp,ceiling}
}

export function apartmentProbe(scene,renderer,fixtures) {
  let generator, probe
  const options = {size:64,position:new THREE.Vector3(0,1.45,4.1)}
  let target, lastSun = -1, revision = -1
  function releaseCapture() {
    generator?.dispose()
    generator = null
    if (probe) {
      probe.mesh.dispose()
      probe.mesh.geometry.dispose()
      probe.mesh.material.dispose()
      probe = null
    }
  }
  function update(weather,level) {
    const daylight = weather.day*(1-.52*weather.clouds)+.4*weather.dusk
    scene.environmentIntensity = .19 + daylight*.13
    // Medium retains its filtered probe and varies intensity only. High
    // refreshes on a substantial weather change or a light switch.
    if (level === 'low' || level === 'ultra-low') {
      if (target) update.release()
      return
    }
    if (target && level==='medium') {
      // A downgrade from High keeps its filtered texture, not the blur targets.
      if (generator) releaseCapture()
      return
    }
    if (target && revision===fixtures.revision && Math.abs(daylight-lastSun)<.2) return
    revision = fixtures.revision
    lastSun = daylight
    const {room,mesh,tint,window,ceiling,lamp} = probe ??= createProbeRoom()
    mesh.setColorAt(window,tint.set(0xb8dcff).multiplyScalar(.18+daylight*3.9))
    mesh.setColorAt(ceiling,tint.set(0xfff2dd).multiplyScalar(fixtures.isOn('kitchen') ? 6 : .36))
    mesh.setColorAt(lamp,tint.set(0xffc875).multiplyScalar(fixtures.isOn('reading') ? 3.1 : .16))
    mesh.instanceColor.needsUpdate = true
    const shadow = renderer.shadowMap.needsUpdate
    try {
      renderer.shadowMap.needsUpdate = false
      generator ??= new THREE.PMREMGenerator(renderer)
      const next = generator.fromScene(room,0,.08,14,options)
      next.texture.name = 'Apartment gloss probe'
      scene.environment = next.texture
      target?.dispose()
      target = next
    } finally {
      renderer.shadowMap.needsUpdate = shadow
      // Medium samples the filtered cube until the room is released.
      // Free the intermediate blur targets once the probe has been baked.
      if (level === 'medium') releaseCapture()
    }
  }
  update.release = () => {
    releaseCapture()
    target?.dispose()
    target = scene.environment = null
  }
  update.dispose = update.release
  return update
}
