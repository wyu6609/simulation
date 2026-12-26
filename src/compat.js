
// A small standards-compatible fallback for WebGL2-capable browsers that
// predate Array.prototype.at (e.g. early iOS 15). No work on newer engines.
if (typeof Array.prototype.at !== 'function') {
  Object.defineProperty(Array.prototype, 'at', {
    configurable: true, writable: true,
    value: function at(index) {
      if (this == null) throw new TypeError('Array.prototype.at called on null or undefined')
      const length = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.trunc(+this.length || 0)))
      const n = Math.trunc(+index || 0)
      const k = n < 0 ? length + n : n
      if (k >= 0 && k < length) return this[k]
    },
  })
}
