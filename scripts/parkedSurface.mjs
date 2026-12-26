// Apply the exact CPU preparation changes to the generated Pearl source.
// Fail on upstream source changes instead of silently reverting the optimization.
export function parkedSurface(code) {
  function edit(from,to) {
    if (code.split(from).length!==2) throw Error('Unexpected Pearl surface source: '+from)
    code=code.replace(from,to)
  }
  edit('function shape(x, y, z) {','function shape(x, y, z, out = []) {')
  edit('if (x >= -1.58 && x <= 1.57 && w <= .74) return [x,y,z]',
    'if (x >= -1.58 && x <= 1.57 && w <= .74) { out[0]=x; out[1]=y; out[2]=z; return out }')
  edit('return [longitudinal, height, s * width]',
    'out[0]=longitudinal; out[1]=height; out[2]=s*width; return out')
  edit('function finishSurface(geo, mat) {',`// Reuse one output triple in the synchronous geometry preparation loop.
const surfacePoint = [0,0,0];
const surfaceShade = (dx,dy) => Math.max(0,1-dx*dx-dy*dy)**2;
function finishSurface(geo, mat) {`)
  edit('  for (let i = 0; i < pos.count; i++) {\n    const x = pos.getX(i),',
    '  const shaped = geo.userData.shaped;\n  if (!shaped || colors) for (let i = 0; i < pos.count; i++) {\n    const x = pos.getX(i),')
  edit('    if (!geo.userData.shaped) pos.setXYZ(i, ...shape(x, y, z));',`    if (!shaped && !(x >= -1.58 && x <= 1.57 && Math.abs(z) <= .74)) {
      shape(x,y,z,surfacePoint);
      pos.setXYZ(i,surfacePoint[0],surfacePoint[1],surfacePoint[2]);
    }`)
  edit('    const shade = (dx, dy) => Math.max(0, 1 - dx * dx - dy * dy) ** 2;',
    '    const shade = surfaceShade;')
  edit('    colors.fill(intensity, 3 * i, 3 * i + 3);',
    '    colors[3*i]=colors[3*i+1]=colors[3*i+2]=intensity;')
  // Keep these fixed contour tables outside the very hot sampling calls.
  // All interpolations retain the original knots and arithmetic order.
  for (const [name,arg] of [['rear','y'],['front','y'],['belt','x'],['sill','x']]) {
    const re = new RegExp('(const '+name+' = [^\\n]+ =>\\n  at\\('+arg+', )(\\[\\n[\\s\\S]*?\\n  \\])')
    const match = code.match(re)
    if (!match) throw Error('Unexpected Pearl profile: '+name)
    edit(match[0], 'const '+name+'Profile = '+match[2].replaceAll('\n  ','\n')+';\n'+match[1]+name+'Profile')
  }
  // The side shoulder and crease tables belong to the static flank profile.
  const start = code.indexOf('function side(x, y) {')
  if (start<0) throw Error('Unexpected Pearl side profile')
  let profiles = ''
  for (const [name,arg] of [['shoulder','y'],['fold','dy']]) {
    const re = new RegExp('(const '+name+' = at\\('+arg+', )(\\[\\n[\\s\\S]*?\\n  \\])')
    const match = code.slice(start).match(re)
    if (!match) throw Error('Unexpected Pearl profile: '+name)
    profiles += 'const '+name+'Profile = '+match[2].replaceAll('\n  ','\n')+';\n'
    edit(match[0],match[1]+name+'Profile')
  }
  edit('function side(x, y) {',profiles+'function side(x, y) {')
  // These terms are exactly zero outside their original fade intervals.
  edit('  const fold = at(dy, foldProfile);','  const fold = door > 0 ? at(dy, foldProfile) : 0;')
  edit('  const facet =\n    0.005','  const facet = x <= 1.76 || x >= 2.148 || y <= 0.5 || y >= 1.12 ? 0 :\n    0.005')
  // Every belt datum exceeds .98, so the final blend weight is zero below it.
  edit('  return mix(z, sill(x), clamp((y - 0.98) / (belt(x) - 0.98)) ** 1.65)',
    '  return y <= 0.98 ? z : mix(z, sill(x), clamp((y - 0.98) / (belt(x) - 0.98)) ** 1.65)')
  return code
}
