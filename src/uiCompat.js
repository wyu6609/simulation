// Optional UI effects must never block navigation when a WebView has an
// incomplete animation API.
export function optionalAnimation(element, frames, options) {
  try { return element.animate?.(frames,options) ?? null }
  catch { return null }
}

// Only the canvas and iframe use inert outside a dialog. They are leaf
// focus targets; preserve their previous tabindex in older WebViews.
const inertLeaves = new WeakMap()
export function setLeafInert(element, value) {
  if ('inert' in element) {
    element.inert = value
    return
  }
  if (value && !inertLeaves.has(element)) {
    inertLeaves.set(element,element.getAttribute('tabindex'))
    element.tabIndex = -1
    element.setAttribute('aria-hidden','true')
  } else if (!value && inertLeaves.has(element)) {
    const previous = inertLeaves.get(element)
    if (previous === null) element.removeAttribute('tabindex')
    else element.setAttribute('tabindex',previous)
    element.removeAttribute('aria-hidden')
    inertLeaves.delete(element)
  }
  element.toggleAttribute('inert',value)
}
