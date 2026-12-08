import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Allow opening the site through GitHub Codespaces addresses (*.app.github.dev)
    allowedHosts: ['.app.github.dev'],
    // Calls to /api/... go to the back end. The browser sees one address,
    // so the sign-in cookie works without extra settings.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
