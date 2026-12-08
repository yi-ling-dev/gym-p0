import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// dev 与 preview 共用同一份代理：preview 不配的话 `npm run preview` 会连不上后端
const apiProxy = {
  '/api': {
    target: 'http://localhost:3000',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/api/, ''),
  },
}

export default defineConfig({
  plugins: [vue()],
  server: { port: 5173, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
})
