import config from './vercel.json' with { type: 'json' }
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  preview: mode === 'showcase' ? { proxy: {}, headers: Object.fromEntries(
    config.headers[0].headers.map(({ key, value }) => [key, value])
  ) } : {},
  plugins: [react()],
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
}))
