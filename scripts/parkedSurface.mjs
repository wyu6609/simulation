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
  return code
}
