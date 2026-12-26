// Start indeterminate in HTML, before the main module is available. Values
// reflect completed scene stages, independent of network and frame rate.
const hud = document.getElementById('loading')
const status = document.getElementById('loadingStage')
const amount = document.getElementById('loadingPercent')
const bar = hud.querySelector('[role="progressbar"]')
let hide
let failed = false

function show(label) {
  clearTimeout(hide)
  hud.hidden = false
  hud.classList.remove('done')
  status.textContent = label
}

function report(percent) {
  amount.textContent = percent + '%'
  bar.setAttribute('aria-valuenow', percent)
  bar.style.setProperty('--fraction', percent / 100)
}

function step(label, percent) {
  if (failed) return
  show(label)
  bar.hidden = false
  report(percent)
}

export const loading = {
  step,
  startupFailed() {
    // Other asset loaders may still report progress after a startup error.
    failed = true
    this.error(`Stopped at “${status.textContent}”. Reload or open the portfolio above.`)
  },
  // Paint before expensive synchronous work without sleeping through a
  // second animation frame. No timer drives the progress itself.
  async stage(label, percent) {
    step(label, percent)
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
  },
  finish() {
    report(100)
    hud.classList.add('done')
    hide = setTimeout(() => { hud.hidden = true }, 250)
  },
  error(label, duration) {
    show(label)
    amount.textContent = ''
    bar.hidden = true
    if (duration) hide = setTimeout(() => { hud.hidden = true }, duration)
  },
}
