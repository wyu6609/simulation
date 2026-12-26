import { levels } from './renderTiers.js'

// A tab restored after an abrupt startup exit may retain sessionStorage even
// though the old WebGL process could not report a context loss. This is a
// conservative, temporary Auto hint, never a persistent visitor setting.
// Browsers which discard the old session cannot provide this signal.
const key = 'simulation:starting:v1'
export function startupRecovery(setting, window, now = Date.now()) {
  let recovered = false, active = false
  try {
    const store = window.sessionStorage
    const previous = Number(store.getItem(key))
    if (setting === 'auto') {
      recovered = previous > 0 && now >= previous && now-previous < 30*60*1000
      store.setItem(key, String(now))
      active = true
    } else active = previous > 0
  } catch {}
  function finish() {
    if (!active) return
    active = false
    try { window.sessionStorage.removeItem(key) } catch {}
    window.removeEventListener('pagehide',finish)
  }
  if (active) window.addEventListener('pagehide',finish)
  return { recovered, finish }
}

export function startupSetting(initial, window) {
  const explicit = new URLSearchParams(window.location.search).get('quality')
  const valid = value => value === 'auto' || levels.includes(value)
  if (valid(explicit)) return explicit
  if (valid(initial)) return initial
  try {
    const saved = window.localStorage.getItem('simulation:graphics')
    if (valid(saved)) return saved
  } catch {}
  return 'auto'
}
