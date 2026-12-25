import { defineConfig } from 'vite'
import { nativeSurfaces } from './scripts/astc.mjs'

export default defineConfig({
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
