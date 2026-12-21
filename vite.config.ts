import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // './' es obligatorio para que los assets funcionen al cargar index.html desde file://
  base: './',
  plugins: [react()],
  server: { host: true, port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
})
