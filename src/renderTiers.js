export const levels = ['ultra-low','low','medium','high']
export const presets = {
  'ultra-low': { shadow: 0, crowd:.15, post:false, ao:false, smaa:false },
  low: { shadow: 512, crowd:.35, post:false, ao:false, smaa:false },
  medium: { shadow:1024, crowd:.70, post:true, ao:false, smaa:false },
  high: { shadow:2048, crowd:1, post:true, ao:true, smaa:true },
}

// Change the WebGL drawing buffer only. The camera, HUD and the desktop
// browser on the monitor always use the full CSS viewport.
export const mobilePixels = {
  'ultra-low': { cap:.87, budget:245_000 },
  low:    { cap:1,    budget:440_000 },
  medium: { cap:1.15, budget:640_000 },
  high:   { cap:1.25, budget:850_000 },
}
export const desktopPixels = {
  'ultra-low': { cap:.8, budget:465_000 },
  low: { cap:1, budget:880_000 },
  medium: { cap:1, budget:1_400_000 },
  high: { cap:1, budget:1_670_000 },
}

// Allow for rounding of animation frame timestamps on 30/60/120 Hz screens.
export const activeInterval = 1000 / 30 - 0.5
// Shared presets keep the small mirror and vanity on the same schedule.
// A tier change resizes the existing textures only when they come into view.
const ultra = { vanity: 256, cabinet: 96, moving: 1000 / 20 - 0.5, idle: 1000 / 10 - 0.5, share: true }
const low = { vanity: 320, cabinet: 128, moving: activeInterval, idle: 1000 / 12 - 0.5, share: true }
const mobile = { vanity: 384, cabinet: 160, moving: activeInterval, idle: 1000 / 15 - 0.5, share: true }
const desktop = { vanity: 640, cabinet: 256, moving: activeInterval, idle: activeInterval, share: false }
// Under pressure reuse the last image longer. A newly exposed edge still
// forces an immediate refresh and the texture never needs reallocating.
const tight = [
  { ...ultra, moving:ultra.idle },
  { ...low, moving:1000 / 20 - .5, idle:ultra.idle },
  { ...mobile, idle:low.idle },
]
export function mirrorBudget(tier, touch, constrained = false) {
  if (constrained && touch && tight[tier]) return tight[tier]
  return tier === 0 ? ultra : tier === 1 ? low : touch ? mobile : desktop
}
