// Seed Auto from the existing WebGL context, then let frameBudget measure
// the actual scene. No GPU identity, network benchmark table, model list,
// second context, or renderer fingerprint is required.
const known = n => Number.isFinite(n) && n > 0
const atMost = (n, limit) => known(n) && n <= limit

export function recommendGraphics({
  touch = false, dpr = 1, cores, memory, maxTexture, maxRenderbuffer,
  hdr = true, screenWidth = 0, screenHeight = 0, userAgent = '',
  platform = '', maxTouchPoints = 0,
} = {}) {
  const maximum = hdr ? 3 : 1
  const limit = Math.min(known(maxTexture) ? maxTexture : Infinity,
    known(maxRenderbuffer) ? maxRenderbuffer : Infinity)
  const result = (tier, ceiling, reason) => ({
    tier: Math.min(maximum, tier), ceiling: Math.min(maximum, ceiling), maximum, reason,
  })
  const appleTouch = (touch || maxTouchPoints > 1) &&
    (/iPhone|iPad|iPod/i.test(userAgent) ||
      (maxTouchPoints > 1 && /Mac/i.test(platform || userAgent)))

  // Genuine low limits and explicit low memory are meaningful; missing
  // deviceMemory and reduced parallelism hints are not proof of a slow GPU.
  if (limit <= 4096 || atMost(memory, 2) || (!appleTouch && atMost(cores, 2)))
    return result(0, 1, 'limited-capabilities')

  if (appleTouch) {
    const short = Math.min(screenWidth, screenHeight)
    const long = Math.max(screenWidth, screenHeight)
    const pixels = short * long * dpr * dpr
    // Broad capability classes, not specific phone models. A large modern
    // phone panel is a positive hint only in combination with HDR and 8K
    // render limits. Tablet screens alone are not evidence of fast silicon.
    const largePhone = short >= 420 && short < 700 && long >= 900 &&
      dpr >= 2.75 && pixels >= 3_400_000 && !atMost(cores, 2)
    const capableTablet = short >= 700 && dpr >= 2 && pixels >= 4_000_000 &&
      known(cores) && cores >= 6 && limit >= 16384
    if (hdr && Number.isFinite(limit) && limit >= 8192 &&
        !atMost(memory, 4) && (largePhone || capableTablet))
      return result(3, 3, 'strong-apple-capabilities')
    // Privacy-limited Apple devices must be allowed to earn High by their
    // measured frame times. Screen/DPR alone never force them down to Low.
    return result(2, 3, 'apple-adaptive')
  }

  // Keep the existing protection for constrained Android-class hardware,
  // without depending on driver strings which may be absent or masked.
  if (touch && limit <= 8192 && atMost(memory, 4))
    return result(0, 1, 'limited-mobile-memory')
  let tier = touch ? 2 : 3
  if (atMost(memory, 4)) tier--
  if (atMost(cores, 4)) tier--
  if (touch && limit <= 8192) tier = Math.min(tier, 1)
  // DPR is not a GPU speed metric. The existing pixel budget caps the
  // actual drawing buffer independently; do not subtract another tier.
  return result(Math.max(0, tier), 3, 'adaptive-capabilities')
}
