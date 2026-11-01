import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // O CORS do bot (src/web.js) só libera http://localhost:5173.
    // strictPort: se a 5173 estiver ocupada, o Vite PARA com erro em vez de subir na 5174
    // (que quebraria o painel com um erro de CORS bem mais difícil de entender)
    port: 5173,
    strictPort: true,
  },
})
