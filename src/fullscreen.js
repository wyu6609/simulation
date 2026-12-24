import './fullscreen.css'

export function setupFullscreen() {
  const root = document.documentElement
  const manual = document.getElementById('manual')
  const toggle = document.getElementById('fullscreen')
  const full = document.getElementById('full')
  const landscape = document.getElementById('landscape')
  const hint = document.getElementById('fullscreenHint')
  const touch = window.matchMedia('(pointer: coarse)')
  const active = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement)
  let locking = false
  let timer

  function announce(message) {
    clearTimeout(timer)
    hint.textContent = message
    if (message) timer = setTimeout(() => (hint.textContent = ''), 5000)
  }

  function sync() {
    const on = active()
    if (!on && locking) {
      locking = false
      try {
        screen.orientation.unlock()
      } catch {
        // Some browsers release orientation automatically when fullscreen ends.
      }
    }
    full.textContent = on ? 'Exit fullscreen' : 'Enter fullscreen'
    landscape.hidden = locking
    toggle.title = !on && touch.matches ? 'Enter landscape fullscreen' : full.textContent
    toggle.setAttribute('aria-label', toggle.title)
    toggle.setAttribute('aria-pressed', String(on))
  }

  async function change(wide, exit = active()) {
    if (manual.open) manual.close()
    announce('')
    if (exit) {
      try {
        await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document)
      } catch {
        if (active()) announce('Use your browser controls to exit fullscreen.')
      }
      return
    }
    if (!active()) {
      try {
        if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' })
        else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen()
        else throw new Error('Fullscreen unavailable')
      } catch {
        announce(
          wide && innerHeight > innerWidth
            ? 'Fullscreen unavailable. Rotate your device for landscape.'
            : 'Fullscreen unavailable in this browser.',
        )
        return
      }
    }
    if (!wide || locking) return
    // Orientation is a separate permission. Keep the game in fullscreen on refusal.
    locking = true
    try {
      await screen.orientation.lock('landscape')
    } catch {
      locking = false
      if (active() && innerHeight > innerWidth) announce('Rotate your device for landscape.')
    }
    sync()
  }

  toggle.addEventListener('click', () => change(touch.matches))
  full.addEventListener('click', () => change(false))
  landscape.addEventListener('click', () => change(true, false))
  document.addEventListener('fullscreenchange', sync)
  document.addEventListener('webkitfullscreenchange', sync)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !manual.open && active() && !event.repeat) change(false)
  })
  touch.addEventListener('change', sync)
  sync()
}
