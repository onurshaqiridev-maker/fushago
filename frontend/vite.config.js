import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Calls to /api/... go to the back end. The browser sees one address,
// so the sign-in cookie works without extra settings.
const proxy = {
  '/api': {
    target: 'http://localhost:3001',
    // If the back end is not running, show a clear message on the website
    // instead of "Something went wrong".
    configure: (server) => {
      server.on('error', (error, req, res) => {
        if (res.headersSent) return
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          error: 'The FushaGo back end is not running. In VS Code, look at the terminal at the bottom for a red error message.',
        }))
      })
    },
  },
}

export default defineConfig({
  plugins: [react()],
  server: {
    // Allow opening the site through GitHub Codespaces addresses (*.app.github.dev)
    allowedHosts: ['.app.github.dev'],
    proxy,
  },
  // "npm run fast" shows the finished, small version of the website: use it for Lighthouse.
  preview: { proxy },
})
