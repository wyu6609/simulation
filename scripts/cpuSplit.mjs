// Opt-in diagnostics only: timestamp CPU submission work, not GPU execution.
export function cpuSplit(code,id) {
  // Git may use CRLF on Windows; source markers use LF.
  code=code.replaceAll('\r\n','\n')
  function replace(source,replacement) {
    if (!code.includes(source)) throw Error('Missing CPU split marker: '+source)
    code=code.replace(source,replacement)
  }
  function span(source,label) {
    replace(source,`{const _t=performance.now();${source};window.cpuSplit.add('${label}',performance.now()-_t)}`)
  }
  if (id.endsWith('/src/apartmentFrame.js')) {
    span('pets.update(time, dt, camera.position, low, balanced, deskGaze, sweeping)','pets')
    // Keep the declared values in their original scope.
    const visibilityLine=code.match(/    const frustum = visibility\.apply\([^\n]+\)/)?.[0]
    if(!visibilityLine)throw Error('Missing CPU split visibility marker')
    replace(visibilityLine,'    let _t=performance.now(); '+visibilityLine+'; window.cpuSplit.add("visibility",performance.now()-_t)')
    replace('    updateNetwork(time)','    _t=performance.now(); updateNetwork(time)'); replace('    textures.update(time)','    textures.update(time); window.cpuSplit.add("displayProps",performance.now()-_t)')
    replace('    const outside = environment(time, dt, false, exterior.visible)','    _t=performance.now(); const outside = environment(time, dt, false, exterior.visible)'); replace('    sound.update(game.state, outside, now * 0.001, time)','    sound.update(game.state, outside, now * 0.001, time); window.cpuSplit.add("environment",performance.now()-_t)')
    replace('    companionPosed = companion(time, dt, false, distantEye)','    _t=performance.now(); companionPosed = companion(time, dt, false, distantEye); window.cpuSplit.add("companion",performance.now()-_t)')
    replace('    reflecting = false\n    try {','    reflecting = false\n    _t=performance.now()\n    try {'); const restore=code.match(/      if \(reflecting\) visibility\.apply\([^\n]+\)\n    }/)?.[0]; if(!restore)throw Error('Missing reflection restore marker'); replace(restore,restore.slice(0,-5)+'      window.cpuSplit.add("reflections",performance.now()-_t)\n    }')
    span('if (!playerPosed) player(camera, game.state, time, dt, scene, true)','player')
    replace('    if (!atDesk) return effects.draw(camera,renderApartment)','    if (!atDesk) { _t=performance.now(); try { return effects.draw(camera,renderApartment) } finally { window.cpuSplit.add("mainDraw",performance.now()-_t) } }'); replace('    try {\n      effects.draw(camera,renderApartment)','    _t=performance.now()\n    try {\n      effects.draw(camera,renderApartment)'); replace('      seatedBody.restore()','      seatedBody.restore(); window.cpuSplit.add("mainDraw",performance.now()-_t)')
    // Nested within mainDraw; do not add these to the stage total.
    replace('  let time = 0', `  const beforeRender=scene.onBeforeRender
  scene.onBeforeRender=function(...args){
    const start=performance.now()
    try { return beforeRender.apply(this,args) }
    finally { window.cpuSplit.add("roomTransforms",performance.now()-start) }
  }
  let time = 0`)
  } else if (id.endsWith('/src/main.js')) {
    replace('  const apartmentFrame = createApartmentFrame({', `  const render=renderer.render
  renderer.render=function(root,...args){
    const start=performance.now()
    try { return render.call(this,root,...args) }
    finally {
      window.cpuSplit.add(root===scene ? "roomRender" : root===outdoorScene ? "outdoorRender" : "otherRender",performance.now()-start)
    }
  }
  const apartmentFrame = createApartmentFrame({`)
    span('game.update(dt)','controls')
    span('computer.project(width, height, touch && (quality.tier === 0 || (low && quality.constrained)), !game.deskZooming, sharpLock)','monitor')
  }
  return code
}
