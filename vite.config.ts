import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { parallelPaperApi } from './server/api.mjs'

export default defineConfig({
  plugins: [react(), parallelPaperApi()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
