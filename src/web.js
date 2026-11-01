import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { listarFila } from './musica.js';

const PORTA = process.env.PORT ?? 3000;

// caminho absoluto da pasta "public" (na raiz do projeto, ao lado de src/),
// assim funciona não importa de qual pasta o bot foi iniciado
const PASTA_PUBLIC = fileURLToPath(new URL('../public', import.meta.url));

export function iniciarServidor(lavalink) {
  const app = express();
  const servidor = createServer(app);
  // CORS: o React em desenvolvimento vai rodar em outra porta (5173)
  const io = new Server(servidor, { cors: { origin: 'http://localhost:5173' } });

  // arquivos da pasta public ficam acessíveis direto: public/teste.html -> /teste.html
  app.use(express.static(PASTA_PUBLIC));

  // Monta o que o painel precisa ver de um servidor do Discord.
  // Atenção: aqui NÃO pode lançar erro se não houver player, é um estado normal.
  function montarEstado(guildId) {
    const player = lavalink.getPlayer(guildId);
    if (!player) return { atual: null, proximas: [] };
    return listarFila(player);
  }

  io.on('connection', (socket) => {
    // o front avisa qual servidor do Discord quer acompanhar
    // (por enquanto, qualquer guildId vale; a segurança vem na Etapa 7)
    socket.on('entrar', (guildId) => {
      if (typeof guildId !== 'string') return;

      // sai da sala anterior, se o front trocar de servidor (socket.id é a sala "pessoal" do socket)
      for (const sala of socket.rooms) {
        if (sala !== socket.id) socket.leave(sala);
      }

      socket.join(guildId);
      // quem acabou de entrar recebe o estado atual na hora, sem esperar a próxima mudança
      socket.emit('fila', montarEstado(guildId));
    });
  });

  // envia o estado atual para TODOS os sockets na sala do guildId
  function notificar(guildId) {
    io.to(guildId).emit('fila', montarEstado(guildId));
  }

  servidor.listen(PORTA, '127.0.0.1', () => console.log(`Painel em http://localhost:${PORTA}`));
  return { notificar };
}
