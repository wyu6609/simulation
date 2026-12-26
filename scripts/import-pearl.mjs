// Generate a standalone vehicle module from a Pearl Garage checkout. Keep
// Three shared with the apartment and exclude the React UI and drive modes.
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { resolve, dirname, extname } from 'node:path'
import { rollup } from 'rollup'
import { parkedHood } from './parkedHood.mjs'
import { parkedWheels } from './parkedWheels.mjs'
import { parkedSurface } from './parkedSurface.mjs'
import { parkedMirrors } from './parkedMirrors.mjs'

const revision = 'afc98a1ac2d6388fe8bbbede7240026dcc99cf29'
if (!process.argv[2]) throw Error('Pass the path to the Pearl Garage checkout at '+revision)
const src = resolve(process.argv[2],'src')
const scene = readFileSync(resolve(src,'scene.js'),'utf8').replaceAll('\r','')
const studio = scene.match(/function studioMap\(\) \{[\s\S]*?\n\}/)?.[0]
if (!studio) throw Error('Unexpected Pearl lighting module')
const hybrid = readFileSync(resolve(src,'hybrid.js'),'utf8').replaceAll('\r','')
const phases = hybrid.match(/const phases = (\{[\s\S]*?\n\})/)?.[1]
if (!phases) throw Error('Unexpected Pearl hybrid cycle')
const entry = `
  import * as THREE from 'three'
  export ${studio}
  export const parkedPhases = ${phases}
  export { createVapor } from './model/vapor'
  export { makePearl } from './model/body'
  export { makeWheels } from './pearlWheels'
  export { rig } from './model/articulation'
  export { createPanels, panels, allPanels } from './inspection'
  export { runningLights } from './model/runningLights'
  export { createMirrors } from './model/reflections'
  export { makeBodyPaint } from './model/bodyPaint'
  export { buildPresets } from './builds'
`
// Specialize the parked model before Pearl merges the seat geometry.
// Keep the original upholstery, head restraints, anchor hardware and belts.
// Neither the service archive nor the driving app's saved state belongs here.
function parkedSource(id) {
  if (id === resolve(src,'data.js')) return 'export const BASE_ODO = 0'
  if (id === resolve(src,'storage.js')) return 'export const read = (_, fallback) => fallback, persist = () => {}'
  if (id === resolve(src,'drive/navigation.js')) return 'export const navigationFrame = () => null, drawNavigation = () => {}'
  let code = readFileSync(id,'utf8').replaceAll('\r','')
  function edit(from,to) {
    const next = code.replace(from,to)
    if (next === code) throw Error('Unexpected Pearl source in '+id)
    code = next
  }
  if (id === resolve(src,'model/engine.js')) return parkedHood(code)
  if (id === resolve(src,'model/articulation.js')) {
    edit('    bay.visible = (positions.hood || 0) > 0',
      '    bay.visible = (positions.hood || 0) > 0\n    if (bay.visible) bay.userData.reveal?.()')
  }
  if (id === resolve(src,'model/vapor.js')) {
    // Exclude the road and lab simulation controls from the parked car.
    edit(/  function road\(dt,[\s\S]*?(?=  function dispose\(\))/, '')
    edit('return { update, road, lab, dispose }','return { update, clear, dispose }')
  }
  if (id === resolve(src,'model/plate.js')) {
    edit('drawPlate(canvas)', "drawPlate(canvas, { state: 'NJ', number: 'A12BCD' })")
  }
  if (id === resolve(src,'model/seats.js')) {
    edit(/import \{ foldedDeck [\s\S]*?(?=\/\/ The SE has)/, '')
    edit('    const first = kit.body.children.length\n', '')
    edit(/      \/\/ Pivot the entire[\s\S]*?(?=      bench\(carpet,)/, '      // Upright 40% seatback and matching carpet.\n')
    edit(/      for \(const part of kit.body.children.slice\(first\)\)[\s\S]*?(?=      box\(m.dark, \[0.952)/, '')
    edit(/      box\(carpet, \[1.051, 0.781,[^\n]+\n/, '')
    edit('sign === 1 ? 0.645 : 0.691','0.691')
  }
  return code
}
// Preserve Pearl's generated surfaces while specializing the parked
// vehicle's transient geometry for first entry on phones.
function parkedBatches(code) {
  function edit(from, to) {
    if (code.split(from).length !== 2) throw Error('Unexpected Pearl batch source: '+from)
    code = code.replace(from,to)
  }
  edit("import * as T from 'three';","import * as T from 'three';\nimport { trimBox, joinFinish, ParkedLinePath, weldFenderSheets, parkedNormals } from './pearlBatch.js';")
  edit("import * as T from 'three';","import * as T from 'three';\nimport { roundedRect } from '../canvasCompat.js';")
  edit('ctx.roundRect(0, 0, 512, 256, 13);','roundedRect(ctx,0, 0, 512, 256, 13);')
  edit('ctx.roundRect(7, 7, 498, 242, 10);','roundedRect(ctx,7, 7, 498, 242, 10);')
  edit("geo.computeVertexNormals();\n    return add(geo, mat)","if (mat.map) geo.computeVertexNormals();\n    return add(geo, mat)")
  edit('if (!geo.userData.fender) geo.computeVertexNormals();','if (!geo.userData.fender) parkedNormals(geo);')
  edit('    joined.computeVertexNormals();','    parkedNormals(joined);')
  edit("new RoundedBoxGeometry(...dims, 2, bevel)","(mat.map ? new RoundedBoxGeometry(...dims, 2, bevel) : trimBox(dims,bevel))")
  edit("function studioMap() {\n  const w = 512,\n    h = w / 2;", "function studioMap(w = 512) {\n  const h = w / 2;")
  // The parked wipers never move. Expand the guide sprite and exhaust
  // bounds for their shader offsets instead of disabling frustum checks.
  edit('  mesh.frustumCulled = false;\n  mesh.name = \'Windshield wipers\';', "  mesh.name = 'Windshield wipers';")
  edit('  glow.frustumCulled = false;', '  glow.geometry.computeBoundingSphere();\n  glow.geometry.boundingSphere.radius += .22;')
  edit('  cloud.frustumCulled = false;', '  const center = new T.Vector3(tip + .5,.6,0);\n  if (body) body.localToWorld(center);\n  geometry.boundingSphere = new T.Sphere(center, 2.3);')
  edit("    const curve = new T.CurvePath();\n    for (let i = 1; i < pts.length; i++)\n      curve.add(new T.LineCurve3(new T.Vector3(...pts[i - 1]), new T.Vector3(...pts[i])));", "    const curve = new ParkedLinePath(pts);")
  edit("function makeKit()", "function makeKit(low = false)")
  edit("function makePearl()", "function makePearl(low = false)")
  edit("...makeKit(), front", "...makeKit(low), front")
  edit("trimBox(dims,bevel)", "trimBox(dims,bevel,low)")
  edit("new T.SphereGeometry(1, 32, 16)", "new T.SphereGeometry(1, low ? 16 : 32, low ? 10 : 16)")
  edit("curve.getLength() / 0.013", "curve.getLength() / (low ? 0.023 : 0.013)")
  edit('const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry;', 'const geo = obj.geometry;')
  edit('const joined = mergeVertices(sheets, 1e-5);','const joined = weldFenderSheets(sheets);')
  edit('const sheet = joined.toNonIndexed();', 'const sheet = joined;')
  edit('    joined.dispose();\n','')
  edit('const finalGeometry = mergeGeometries(batch);','const finalGeometry = joinFinish(batch);')
  edit('end += g.attributes.position.count;', 'end += g.index?.count ?? g.attributes.position.count;')
  edit('const t = Math.min(1, Math.max(0, (x - a) / (b - a)));\n  return t * t * (3 - 2 * t)',`if (x <= a) return 0
  if (x >= b) return 1
  const t = (x-a)/(b-a);
  return t * t * (3 - 2 * t)`)
  edit('  const bow = smooth(-x, 1.58, 2.14);',`  // Within the central cabin none of the panel deformations apply.
  if (x >= -1.58 && x <= 1.57 && w <= .74) return [x,y,z]
  const bow = smooth(-x, 1.58, 2.14);`)
  edit(`    const [end, b] = points[i],
      [start, a] = points[i - 1];
    if (x <= end) return mix(a, b, (x - start) / (end - start))`,
  `    const end = points[i][0];
    if (x <= end) {
      const start = points[i-1][0];
      return mix(points[i-1][1],points[i][1],(x-start)/(end-start))
    }`)
  edit("    geo.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));",`    const xyz = new Float32Array(3*points.length);
    for (let i=0; i<points.length; i++) {
      xyz[i*3] = points[i][0];
      xyz[i*3+1] = points[i][1];
      xyz[i*3+2] = points[i][2];
    }
    geo.setAttribute('position', new T.BufferAttribute(xyz,3));`)
  edit('  for (const obj of [...body.children]) {\n    if (obj.isMesh && !obj.material.map) {',`  for (let i=body.children.length-1; i>=0; i--) {
    const obj=body.children[i];
    if (obj.isMesh && !obj.material.map) {`)
  return code
}

const bundle = await rollup({
  input:'stock', external:id => id==='three' || id.startsWith('three/'),
  plugins:[{
    name:'original-pearl',
    resolveId(id,parent) {
      if (id==='stock') return id
      if (!id.startsWith('.')) throw Error('Unexpected dependency '+id)
      const path = resolve(parent==='stock' ? src : dirname(parent),id+(extname(id) ? '' : '.js'))
      if (!existsSync(path)) throw Error('Missing '+path)
      return path
    },
    load(id) {
      return id==='stock' ? entry : parkedSource(id)
    },
  }],
})
const {output} = await bundle.generate({format:'es',banner:
  '// Generated by scripts/import-pearl.mjs from wyu6609/pearl-garage @ '+revision+'\n'+
  '// Original Pearl, stock paint, wheels, optics and articulations. Empty cargo bay, upright rear bench and generic NJ plates.'})
if (output.length!==1) throw Error('Unexpected dynamic imports')
writeFileSync('src/garage/pearl.js',parkedMirrors(parkedSurface(parkedBatches(parkedWheels(output[0].code).replace(/[ \t]+$/gm,'').trimEnd())))+'\n')
await bundle.close()
