import * as T from 'three'

// Portrait-sized phone, with a satin metal edge and an inset rounded glass.
export const phoneDisplay = Object.freeze({ width: .071, height: .071 * 844 / 390, pixelsX: 390, pixelsY: 844 })
function rounded(w, h, r) {
  const s = new T.Shape(), x = w / 2, y = h / 2
  s.moveTo(-x+r,-y); s.lineTo(x-r,-y); s.quadraticCurveTo(x,-y,x,-y+r)
  s.lineTo(x,y-r); s.quadraticCurveTo(x,y,x-r,y)
  s.lineTo(-x+r,y); s.quadraticCurveTo(-x,y,-x,y-r)
  s.lineTo(-x,-y+r); s.quadraticCurveTo(-x,-y,-x+r,-y)
  return s
}
export function createSmartphone() {
  const group = new T.Group()
  group.name = 'Handheld smartphone'
  group.visible = false
  const body = new T.Mesh(new T.ExtrudeGeometry(rounded(.079,.164,.011), {
    depth:.008, bevelEnabled:false, curveSegments:5,
  }).translate(0,0,-.004), new T.MeshStandardMaterial({color:0x50515a,roughness:.39,metalness:.42}))
  body.name = 'Phone titanium frame'
  const glass = new T.Mesh(new T.ShapeGeometry(rounded(.077,.162,.01),5),
    new T.MeshBasicMaterial({color:0x111218}))
  glass.position.z=.0042
  glass.name='Phone black glass'
  const screen = new T.Mesh(new T.ShapeGeometry(rounded(phoneDisplay.width,phoneDisplay.height,.0061),5),
    new T.MeshBasicMaterial({color:0x211b32}))
  screen.position.z=.0045
  screen.name='Phone portrait display'
  group.add(body,glass,screen)
  return { group, screen }
}
