// Keep the authored hood, seals, hinges, molded cover and hybrid lid. The
// visitor can lift the hood, but the workshop harness, individual fasteners
// and subsurface parts have no interaction here. Retain just the profile
// visible from the standing camera. All dimensions below are in millimetres.
export function parkedHood(source) {
  function part(from, to) {
    const start = source.indexOf(from), end = source.indexOf(to,start+from.length)
    if (start < 0 || end < 0) throw Error('Unexpected Pearl hood section '+from)
    return source.slice(start,end)
  }
  const bonnet = part('function bonnet(', 'export function addEngine(')
    .replace(/      for \(const t of \[0\.04,[\s\S]*?(?=      \/\/ Bring both hinge)/,'')
    .replace('const trim = makeKit(), pins = makeKit()', 'const trim = makeKit()')
    .replace(/  for \(const i of \[5, 13,[\s\S]*?(?=  const cover = batchParts)/,'')
    .replace(/  const clips = batchParts[\s\S]*?(?=  kit.body.add\(cover\))/,'')
  if (bonnet.includes('pins.') || bonnet.includes('kit.box(')) throw Error('Unexpected hood fasteners')
  const shape = part('  const xyz = ', '  const bolt = ')
  const cover = part('  const cover = [','  hose(m.gunmetal, 5,')
  const lid = part('  block(alloy, 255,','  mark(\'inverterLid\')')
  return `
import { Group } from 'three'
import { batchParts, makeKit, samples } from './parts.js'
import { panels } from '../inspection.js'
${bonnet}
export function addEngine(exterior, hood) {
  bonnet(exterior, hood)
  const bay = new Group()
  bay.name = 'engine-bay'
  bay.visible = false
  bay.userData.reveal = () => {
    const kit = makeKit(true)
    buildTop(kit)
    bay.add(batchParts(kit.body))
    delete bay.userData.reveal
  }
  exterior.body.add(bay)
}

function buildTop(kit) {
  const { m, box, patch, strip } = kit
${shape}
  const plastic = m.dark, alloy = m.metal
  // Continuous shadowed tray, firewall, end panels and radiator return.
  block(m.black, 0, 520, 651, 1240, 1000, 320)
  block(m.black, 0, 919, 943, 1200, 87, 269)
  block(m.dark, 0, 893, 1061, 1110, 80, 34, 8)
  block(m.black, 0, 175, 865, 1100, 95, 109)
  for (const s of [-1,1]) {
    block(m.black, s*545, 535, 854, 112, 870, 140)
    block(m.paint, s*534, 687, 936, 96, 400, 127, 16)
    disk(m.paint, s*497, 753, 924, 89, 84)
    disk(m.gunmetal, s*497, 753, 1008, 45, 11)
  }
  block(m.gunmetal,-136,567,871,486,385,151,10)
  for (let i=0;i<4;i++) block(m.dark,-269+85*i,404,872,66,173,118,25)
  block(m.black,-133,334,886,389,47,47,9)
${cover}
  block(m.gunmetal,248,556,852,300,379,100,12)
${lid}
  block(m.black,300,602,988,91,218,24,10)
  block(m.amber,300,595,1014,63,207,42,8)
  // Readable filler caps and the three molded housings.
  for (const [z,d,h] of [[-463,403,981],[372,785,1040]]) {
    block(m.metal,z,d,h-93,105,122,186,12)
    disk(m.black,z,d,h,28,17)
  }
  for (const [z,d,y,w,l] of [[-466,568,994,115,124],[486,515,1012,113,224],[449,257,968,136,212]]) {
    block(m.black,z,d,y-110,w,l,196)
    block(m.dark,z,d,y-13,w+6,l+6,26,8)
    for (let i=-1;i<=1;i++) block(m.gunmetal,z+23*i,d,y+2,4,l*.7,4)
  }
}
`
}
