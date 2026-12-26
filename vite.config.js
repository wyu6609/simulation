import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { nativeSurfaces } from './scripts/astc.mjs'

// Invalidate stored meshes whenever a generator, its schema or Three changes.
function revision(files) {
  const model = createHash('sha256')
  for (const file of files) {
    model.update(readFileSync(new URL('./src/' + file + '.js', import.meta.url)))
  }
  model.update(readFileSync(new URL('./package-lock.json', import.meta.url)))
  return JSON.stringify(model.digest('hex'))
}

export default defineConfig({
  define: {
    __GARAGE_LOD_REVISION__: revision(['garage/pearl','garage/pearlBatch','garage/parkingDetail','garage/parkedFinishes','garage/renderLod','garage/lodCache','garage/level']),
    __CAT_REVISION__: revision(['cats', 'catLod', 'catPicking', 'pearlCats', 'catFur', 'catCache']),
    __CHARACTER_REVISION__: revision(['companionBake.worker', 'companionWorker', 'characterCache',
      'companion', 'companionHair', 'companionSurface', 'companionLod', 'island', 'player/driverHead', 'stagedBuild']),
  },
  base: './',
  plugins:[nativeSurfaces()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },
      },
    },
    chunkSizeWarningLimit: 620,
  },
})
