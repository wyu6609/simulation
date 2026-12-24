import { texture } from './displays.js'
import { laptop } from './island.js'

function keyboard(c) {
  c.fillStyle = '#525260'
  c.fillRect(0, 0, 720, 288)
  c.textAlign = 'center'
  c.font = '14px monospace'
  const rows = [' ············· ', '`1234567890-=', 'QWERTYUIOP[]', "ASDFGHJKL;'", 'ZXCVBNM,./', '      ']
  rows.forEach((row, i) => {
    const y = i * 48 + 3
    let x = 3
    const modifier = 46 + (i - 1) * 23
    const widths =
      i === 5
        ? [52, 52, 59, 67, 259, 67, 59, 52, 47]
        : i === 0
          ? Array(15).fill(47.6)
          : i === 1
            ? [...Array(13).fill(48), 90]
            : [modifier, ...Array(row.length).fill(46), 714 - row.length * 46 - modifier]
    widths.forEach((width, j) => {
      c.fillStyle = '#151521'
      c.beginPath()
      c.roundRect(x, y, width - 4, 42, 6)
      c.fill()
      c.fillStyle = '#f5f4fa'
      c.fillText(row[j - (i > 1 ? 1 : 0)] || '', x + width / 2, y + 25)
      x += width
    })
  })
}

// A little open illustration project, drawn once into the laptop's display.
function workspace(c, w, h) {
  const rect = (x, y, width, height, color) => {
    c.fillStyle = color
    c.fillRect(x, y, width, height)
  }
  const dot = (x, y, r, color) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const palette = ['#fe797d', '#ffd173', '#69ce99', '#4797ec', '#9d71ec', '#f398d9']
  const bg = c.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#654df6')
  bg.addColorStop(0.6, '#fd9273')
  bg.addColorStop(1, '#ea4e89')
  rect(0, 0, w, h, bg)
  rect(0, 0, w, 24, '#17132595')
  c.font = 'bold 13px sans-serif'
  c.fillStyle = '#fff'
  c.fillText('  Design     File     Edit     View     Object', 10, 17)
  rect(25, 40, 750, 408, '#292837')
  rect(25, 40, 750, 41, '#181726')
  for (let i = 0; i < 3; i++) dot(46 + i * 20, 60, 6, palette[i])
  c.fillStyle = '#dddde7'
  c.fillText('Hudson   /   Winter Collection', 310, 65)
  rect(165, 81, 465, 367, '#545567')
  for (let i = 0; i < 12; i++) {
    rect(39, 107 + i * 26, 12, 12, i < 6 ? palette[i] : '#818192')
    rect(61, 110 + i * 26, 55 + ((i * 19) % 40), 5, '#838498')
    rect(649, 106 + i * 25, 65 + ((i * 11) % 41), 6, '#838498')
  }
  palette.forEach((p, i) => rect(648 + i * 18, 408, 17, 20, p))
  const paper = c.createLinearGradient(0, 109, 0, 416)
  paper.addColorStop(0, '#2263a5')
  paper.addColorStop(0.55, '#fea287')
  paper.addColorStop(1, '#f8cd91')
  rect(266, 109, 264, 307, paper)
  dot(396, 278, 58, '#ffdf93')
  c.fillStyle = '#fffaf2'
  c.font = 'bold 42px Georgia,serif'
  c.fillText('HUDSON', 299, 177)
  c.font = '14px sans-serif'
  c.fillText('N E W   J E R S E Y', 336, 200)
  for (let i = 0; i < 3; i++) {
    for (let x = 0; x < 264; x++) {
      const y = 299 + 32 * i + Math.sin(x * 0.022 + i * 2) * 24 + Math.cos(x * 0.049) * 7
      rect(266 + x, y, 1, 416 - y, ['#a56e8a', '#534772', '#1d294f'][i])
    }
  }
  rect(197, 455, 406, 45, '#ffffff6a')
  for (let i = 0; i < 12; i++) dot(220 + i * 33, 478, 14, palette[(5 * i + 3) % 6])
  rect(357, 0, 86, 20, '#11121d')
}

function emblem(c) {
  c.fillStyle = '#34313d'
  c.beginPath()
  c.moveTo(60, 38)
  c.bezierCurveTo(14, 12, 1, 72, 35, 111)
  c.bezierCurveTo(46, 123, 53, 106, 69, 114)
  c.bezierCurveTo(87, 122, 97, 103, 103, 86)
  c.bezierCurveTo(83, 77, 82, 57, 100, 45)
  c.bezierCurveTo(90, 29, 75, 30, 60, 38)
  c.fill()
  c.beginPath()
  c.ellipse(70, 18, 18, 8, -0.82, 0, 2 * Math.PI)
  c.fill()
}

export function addMacBook(b) {
  const p = b.group(laptop.x, laptop.y, laptop.z, Math.PI)
  const silver = 0xc9ced8
  b.shadow(p, 0, 0.001, 0, 0.5, 0.36)
  b.box(p, 0, 0.0075, 0, 0.356, 0.013, 0.236, silver, 0.006)
  b.box(p, 0, 0.0142, 0.065, 0.151, 0.0003, 0.091, 0x787983)
  b.box(p, 0, 0.0145, 0.065, 0.149, 0.0003, 0.089, 0xbec4cc)
  b.box(p, 0, 0.012, -0.112, 0.321, 0.008, 0.01, 0x242434)
  b.label(p, 0, 0.0146, -0.044, 0.3, 0.119, texture(720, 288, keyboard)).rotation.x = -Math.PI / 2
  for (const side of [-1, 1]) {
    for (const z of [-0.075, -0.05]) b.box(p, 0.178 * side, 0.008, z, 0.001, 0.004, 0.012, 0x252733)
    for (let i = 0; i < 4; i++)
      b.box(p, (0.158 + i * 0.003) * side, 0.0142, -0.044, 0.0013, 0.0003, 0.108, 0x656872)
  }
  const lid = b.group(0, 0.014, -0.114, 0, p)
  lid.rotation.x = -0.24
  b.box(lid, 0, 0.115, 0, 0.356, 0.23, 0.006, silver, 0.003)
  b.box(lid, 0, 0.115, 0.003, 0.353, 0.227, 0.001, 0x0a0911)
  b.label(lid, 0, 0.118, 0.0038, 0.342, 0.213, texture(800, 500, workspace))
  b.label(lid, 0, 0.115, -0.0035, 0.048, 0.048, texture(120, 120, emblem)).rotation.y = Math.PI
}
