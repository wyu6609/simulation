import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { nativeSurfaces } from './scripts/astc.mjs'

// Invalidate stored meshes whenever a generator, its schema or Three changes.
const model = createHash('sha256')
for (const file of ['cats', 'catLod', 'catPicking', 'pearlCats', 'catFur', 'catCache']) {
  model.update(readFileSync(new URL('./src/' + file + '.js', import.meta.url)))
}
model.update(readFileSync(new URL('./package-lock.json', import.meta.url)))

export default defineConfig({
  define: { __CAT_REVISION__: JSON.stringify(model.digest('hex')) },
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
