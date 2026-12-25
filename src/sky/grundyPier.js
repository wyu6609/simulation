// [east, distance from the building] in metres. The crowd sits on the two
// sides of each table using this same plan, including the parasol scale.
export const pierTables = [
  [-4,147], [-4,153], [-4,159], [-4,176], [-4,182], [-4,193], [-4,199],
  [-9.5,141], [-9.5,147], [-9.5,159], [-9.5,176], [-9.5,182], [-9.5,193], [-9.5,199],
]
const DECK = 2, LIGHT = 6, ROOF = 9, TIMBER = 10
const black = 0x252c35, oak = 0xa47348, brass = 0xe5b472
const planks = 0xaf9982, trim = 0x876f5b, coping = 0xd0b99b
const { sin, cos, PI } = Math

// A circular compass rose set into the boards between the benches. Fan the
// last ring out to a square so the inlay meets the pier on the same plane.
function compass({ face },x,d) {
  const at = (a,r) => [x+cos(a)*r,d+sin(a)*r,0]
  const rim = a => at(a,4/Math.max(Math.abs(cos(a)), Math.abs(sin(a))))
  for (let i=0;i<32;i++) {
    const a = i*PI/16, b = (i+1)*PI/16
    const tip = i => i%4 ? .84 : i%8 ? 2.04 : 2.9
    const u = at(a,tip(i)), v = at(b,tip(i+1))
    face(i%4<2 ? 0x5c605c : 0x2f4755,DECK,[x,d,0],u,v)
    face(coping,DECK,u,v,at(b,3.12),at(a,3.12))
    face(0x56483f,DECK,at(a,3.12),at(b,3.12),at(b,3.46),at(a,3.46))
    face(planks,DECK,at(a,3.46),at(b,3.46),rim(b),rim(a))
  }
}

// The edge path runs clockwise around the pier with the river on its left.
// Slim iron rails share the fascia geometry draw, even on the curved tip.
function perimeter({ batch:{ wall,box,face },falloff,mobile }) {
  function edge(x,d,u,v,piles=true) {
    const length = Math.hypot(u-x,v-d)
    const dx = (u-x)/length, dd = (v-d)/length
    const at = (l,y,off=0) => [x+l*dx+off*dd,d+l*dd-off*dx,y]
    wall(0x54413a,TIMBER,x,d,u,v,-.84,-.28)
    wall(coping,0,x,d,u,v,-.28,0)
    for (const y of [.38,1.08]) wall(black,0,x,d,u,v,y,y+.115)
    face(black,0,at(0,1.195),at(length,1.195),at(length,1.195,.16),at(0,1.195,.16))
    const posts = Math.max(1, Math.round(length/(mobile ? 1.95 : 1.36)))
    for (let i=0;i<posts;i++) {
      const t = length*(i+.5)/posts
      // Small standoff leaves the cap rail uninterrupted.
      face(black,0,at(t-.074,0,.04),at(t+.074,0,.04),at(t+.074,1.1,.04),at(t-.074,1.1,.04))
    }
    if (!piles) return
    const count = Math.max(1,Math.round(length/6))
    for (let i=0;i<count;i++) {
      const [px,pd] = at(length*(i+.5)/count,0,.54)
      box(0x473732,px,pd,-2.18,.72,.72,1.34,TIMBER,false)
      falloff(px,pd,1.25,1.25,.38)
    }
  }
  edge(-33,132,-33,151)
  edge(-33,151,-13,151)
  edge(-13,151,-13,208)
  edge(-13,208,50,208)
  edge(56,202,56,191)
  edge(50,185,13,185)
  edge(13,185,13,132)
  for (const d of [191,202]) {
    const steps = mobile ? 4 : 6
    for (let i=0;i<steps;i++) {
      const a = ((d===202 ? 1 : 0)-i/steps)*PI/2
      const b = a-PI/(2*steps)
      const x = 50+6*cos(a), z = d+6*sin(a), u = 50+6*cos(b), v = d+6*sin(b)
      face(planks,DECK,[50,d,0],[x,z,0],[u,v,0])
      edge(x,z,u,v,i%3===1)
    }
  }
}

function boardwalk(ctx) {
  const {batch, lamp, bench, planter} = ctx
  const { top } = batch
  // Keep a wide, uninterrupted strip on the right of the market stalls.
  top(trim,DECK,-13,-12.2,132,208)
  top(planks,DECK,-12.2,-1.4,132,208)
  top(coping,DECK,-1.4,-1,132,208)
  top(0xbba994,DECK,-1,12.2,132,208)
  top(trim,DECK,12.2,13,132,185)
  top(planks,DECK,12.2,23.5,185,208)
  top(planks,DECK,23.5,31.5,185,193)
  top(planks,DECK,23.5,31.5,201,208)
  top(planks,DECK,31.5,50,185,208)
  top(planks,DECK,50,56,191,202)
  compass(batch,27.5,197)
  perimeter(ctx)
  for (const d of [134,150,166,182]) lamp(12.2,d)
  for (const d of [155,171,189]) lamp(-12.35,d)
  for (const x of [-10,6,22,38,50]) lamp(x,207.52)
  for (const x of [15,29,45]) lamp(x,185.7)
  lamp(55.22,196.5)
  for (const x of [21,34]) {
    bench(x,196)
    planter(x,194.4,3.55,1.68)
  }
  for (const d of [143,157,173]) {
    planter(11.42,d,1.48,3.15)
  }
}

// Red standing-seam roofs on open steel posts. The smaller market pavilion
// is hipped, the pier-end shelter has a raised east-west ridge and gables.
function pavilion({batch:{face,box,wall},falloff,lamps},x,d,w,l,hipped) {
  const left=x-w/2, right=x+w/2, front=d-l/2, back=d+l/2
  const h = hipped ? 3.24 : 3.94
  const peak = h + (hipped ? 2.38 : 2.07)
  const ridge = hipped ? .83 : w/2
  const west = [x-ridge,d,peak], east = [x+ridge,d,peak]
  const roof = 0x975a65, eave = 0x56353e
  for (const z of [front,back]) {
    face(roof,ROOF,[left,z,h],[right,z,h],east,west)
    wall(eave,0,left,z,right,z,h-.21,h)
    const b=z===front ? front+.5 : back-.5
    box(black,x,b,h-.21,w-.62,.33,.37)
    for (const a of [left+.49, x, right-.49]) {
      box(black,a,b,.48,.24,.24,h-.69)
      box(0x54514a,a,b,0,.44,.44,.48)
      falloff(a,b,.66,.66,.78)
      for (const side of [-1,1]) {
        if ((a-x)*side>0) continue
        face(black,0,[a,b,h-.92],[a+.79*side,b,h-.21],[a+1.08*side,b,h-.21],[a,b,h-1.16])
      }
    }
    // The strips run up the roof pitch with a small raised rib.
    const divisions = hipped ? 6 : 9
    for (let i=1;i<divisions;i++) {
      const k = i/divisions-.5
      const a = x+w*k, b=x+ridge*k*2
      face(eave,ROOF,[a,z,h+.04],[a+.074,z,h+.04],[b+.074,d,peak+.04],[b,d,peak+.04])
    }
  }
  for (const a of [left,right]) {
    if (hipped) {
      face(roof,ROOF,[a,front,h],[a,back,h],a===left ? west : east)
      wall(eave,0,a,front,a,back,h-.21,h)
    } else {
      for (const z of [front,back])
        face(eave,0,[a,z,h],[a,d,peak],[a,d,peak-.22],[a,z,h-.22])
    }
  }
  box(eave,x,d,peak-.06,2*ridge,.19,.2,ROOF)
  box(0xffd09c,x,front+.42,h-.33,w*.9,.12,.12,LIGHT)
  lamps.push([x,h-.26,-front,0,3.5])
  falloff(x,d,w*.84,l*.91,.75)
  falloff(x+1.7,d+.92,w*.74,l*.73,.56)
  falloff(x,d,w*.84,l,1,1)
}

function market(ctx) {
  const { batch:{face,box,wall},falloff,table } = ctx
  const colors = [0xffdb94,0xe47a4f,0xffebb5,0xffcb80,0xfdecca,0xc85e43]
  pierTables.forEach(([x,d],i) => table(x,d,colors[i%colors.length],0,1.1))
  function tent(x,d,roof,base) {
    const h = 2.65, r = 2
    const corners = [[x-r,d-r,h],[x+r,d-r,h],[x+r,d+r,h],[x-r,d+r,h]]
    for (let i=0;i<4;i++) {
      const a = corners[i], b = corners[(i+1)%4]
      face(roof,0,a,b,[x,d,3.95])
      wall(base,0,a[0],a[1],b[0],b[1],h-.28,h)
      const px=x+(a[0]-x)*.9, pd=d+(a[1]-d)*.9
      wall(black,0,px-.06,pd,px+.06,pd,0,h)
    }
    box(base,x+1.46,d,0,.61,3.23,.9)
    box(oak,x+1.46,d,.9,.76,3.4,.12,TIMBER)
    for (let i=-1;i<=1;i++) {
      box([0xc74b32,brass,0x7c9855][i+1],x+1.49,d+i,1.02,.46,.76,.27)
    }
    falloff(x+.75,d+.4,3.6,3.6,.73)
    falloff(x,d,3.75,3.75,.8,1)
  }
  tent(-9.5,135,0x3083b8,0xcc4357)
  tent(-4,135,0xedbb66,0x865144)
  tent(-4,141,0x596782,0xb2584e)
  tent(-9.5,153,0xf7efdf,0x398387)
  tent(-9.5,187.5,0xe8ddc1,0x805a45)
  tent(-4,187.5,0x448683,0xd58740)
  for (const x of [-9.5,-4]) {
    const d = 203.8
    for (const side of [-1,1]) {
      const a = x+side*.88
      box(black,a,d,0,.15,1.76,.37)
      box(black,a,d,.37,.15,.68,.37)
      box(oak,x,d+side*.84,.37,2.52,.34,.1,TIMBER)
    }
    box(0xb8824c,x,d,.74,2.52,.86,.11,TIMBER)
    falloff(x,d,2.2,1.95,.62)
  }
  pavilion(ctx,-6.75,167.5,9,9,true)
  pavilion(ctx,43,197,12,8,false)
}

// Rubber safety tiles, twin climbing towers, an elevated bridge, slide
// and a swing frame. Keep the approach from the promenade at grade.
function playground({ batch:{face,box,wall,top},lamp,bench,falloff }) {
  const rubber = 0x728083
  top(rubber,1,-33,-13,132,134.5)
  top(rubber,1,-33,-13,149.5,151)
  top(rubber,1,-33,-31.8,134.5,149.5)
  top(rubber,1,-17,-13,134.5,149.5)
  top(0x398599,1,-31.8,-17,134.5,149.5)
  for (const [x,d,h] of [[-28,144,3.35],[-22.5,144,2.75]]) {
    const y=h+2
    for (const sign of [-1,1]) {
      for (const side of [-1,1]) {
        box(black,x+sign*1.08,d+side*1.08,0,.17,.17,h-.18)
        box(black,x+sign*1.08,d+side*1.08,h,.17,.17,2)
      }
      box(0x87ab43,x,d+sign,h,1.99,.14,1.2)
    }
    box(0xd29d40,x,d,h-.18,2.35,2.35,.18)
    box(0x40887c,x,d,y,3,3,.16)
    const corners = [[x-1.5,d-1.5,y+.16],[x+1.5,d-1.5,y+.16],[x+1.5,d+1.5,y+.16],[x-1.5,d+1.5,y+.16]]
    for (let i=0;i<4;i++) face(0x27816a,0,corners[i],corners[(i+1)%4],[x,d,y+1.7])
    falloff(x,d,3,4,.56)
  }
  face(oak,TIMBER,[-26.825,143,3.35],[-23.675,143,2.75],[-23.675,145,2.75],[-26.825,145,3.35])
  for (const d of [143,145]) {
    face(0x99b454,0,[-26.825,d,3.35],[-23.675,d,2.75],[-23.675,d,3.96],[-26.825,d,4.56])
  }
  // Bent open slide, with a shallow landing below its sloping chute.
  const slide = [[-28,142.825,3.35],[-28,141.5,2.99],[-27.5,140,1.84],[-26.5,138.6,.5],[-25.6,138,.38]]
  for (let i=1;i<slide.length;i++) {
    const [x,d,h] = slide[i-1], [u,v,k] = slide[i]
    face(0xdf984a,0,[x-.6,d,h],[x+.6,d,h],[u+.6,v,k],[u-.6,v,k])
    for (const r of [-.6,.6])
      face(0xc95b34,0,[x+r,d,h],[x+r,d,h+.38],[u+r,v,k+.38],[u+r,v,k])
  }
  for (const side of [-1,1]) box(black,-22.5+side*.48,142.76,0,.1,.13,2.8)
  for (let i=1;i<=7;i++) box(brass,-22.5,142.74,i*.36,.94,.12,.11)
  box(0xbf613a,-21.4,138,2.9,5,.18,.16)
  for (const x of [-23.68,-19.12]) {
    for (const d of [136.7,139.3])
      face(black,0,[x-.1,d,0],[x+.1,d,0],[x+.1,138,2.9],[x-.1,138,2.9])
  }
  for (const x of [-22.4,-20.4]) {
    box(0xf5b737,x,138,.56,.82,.5,.12)
    for (const r of [-.38,.38]) wall(black,0,x+r-.04,138,x+r+.04,138,.68,2.9)
  }
  for (const d of [138,146]) bench(-14.1,d,true)
  lamp(-32.25,133)
  lamp(-32.25,150.2)
}

export function buildGrundyPier(ctx) {
  boardwalk(ctx)
  market(ctx)
  playground(ctx)
}
