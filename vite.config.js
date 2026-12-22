import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publicCoach } from './scripts/coach-config.js'

const coach = publicCoach(process.env)
const coachFile = coach.mode === 'off' ? './src/coachOff.jsx' : './src/coach.jsx'
export default defineConfig({
  base: './',
  envDir: false,
  envPrefix: [],
  define: { __COACH__: JSON.stringify(coach) },
  resolve: { alias: { 'virtual:hiyori-coach': fileURLToPath(new URL(coachFile, import.meta.url)) } },
  server: {
    watch: { ignored: ['**/server/**', '**/test-results/**', '**/docs/**', '**/Hiyori.html'] },
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem,key,secret}', '**/.git/**', '**/server/**', '**/.venv/**'],
    },
  },
  build: {
    outDir: 'docs',
    // Keep the framework cacheable across updates to the lessons.
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          /node_modules\/(react|react-dom|scheduler)\//.test(id)
            ? 'react'
            : // Lesson text changes on its own schedule. Plain data without imports.
              /\/src\/(core\/u|support\/s|readings|romaji|usage|scenes|aiTasks)/.test(id)
              ? 'lessons'
              : undefined,
      },
    },
  },
  plugins: [react()],
})
