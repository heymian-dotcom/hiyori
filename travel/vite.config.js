import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { membership } from './member/config.js'
import { buildPack } from './scripts/offline.js'
const account = membership(process.env.TRAVEL_MEMBERS === '1')
const workerVersion = createHash('sha256')
  .update(readFileSync(new URL('./scripts/worker.js', import.meta.url)))
  .update(readFileSync(new URL('./src/pack-store.js', import.meta.url)))
  .digest('hex')
  .slice(0, 16)
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  envDir: false,
  envPrefix: [],
  plugins: [react(), buildPack()],
  resolve: { alias: { 'virtual:trip-members': account.target } },
  define: {
    __TRAVEL_WEB__: JSON.stringify(account.config),
    __TRAVEL_WORKER_VERSION__: JSON.stringify(workerVersion),
  },
  server: {
    fs: {
      allow: [fileURLToPath(new URL('..', import.meta.url))],
      deny: ['.env*', '*.secret', '**/.git/**', '**/server/**', '**/functions/**'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/src\/school\/(dialogues|vocabulary|passages|latin)\.js$/.test(id)) return 'textbook'
          if (/\/src\/data\/(tokyo|osaka|pocket|keepsakes|feedback)/.test(id)) return 'journeys'
          if (/\/node_modules\/(react-dom|react|scheduler)\//.test(id)) return 'react'
          if (id.includes('/node_modules/@firebase/') || id.includes('/node_modules/firebase/'))
            return 'identity'
        },
      },
    },
  },
})
