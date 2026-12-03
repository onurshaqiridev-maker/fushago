import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // When the website asks for /api/..., send it to the back end on port 3001.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
