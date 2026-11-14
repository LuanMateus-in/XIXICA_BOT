import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // strictPort: se a 5173 estiver ocupada, o Vite PARA com erro em vez de subir em outra porta
    port: 5173,
    strictPort: true,
    // em desenvolvimento, o Vite repassa o Socket.IO para o bot: o front usa io() sem URL
    // nos dois modos (dev e build servido pelo Express), e o CORS deixa de ser necessário
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      // login com o Discord (o cookie de localhost:3000 também vale aqui: cookie ignora a porta)
      '/auth': { target: 'http://localhost:3000' },
      '/icone.png': { target: 'http://localhost:3000' }, // ícone da aba (a foto do bot)
      '/temas': { target: 'http://localhost:3000' }, // imagens de fundo dos temas especiais
    },
  },
})
