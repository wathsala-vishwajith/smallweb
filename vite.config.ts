import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
  ],
  server: {
    proxy: {
      '/api/smallweb/feed/': {
        target: 'https://kagi.com',
        changeOrigin: true,
        rewrite: () => '/api/v1/smallweb/feed/',
      },
    },
  },
})
