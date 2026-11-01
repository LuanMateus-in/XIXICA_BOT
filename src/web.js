import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  ErroMusica, adicionar, buscar, conferirId, listarFila, mensagemDeErro, mover, pular, remover,
  resumirMusica,
} from './musica.js';

const PORTA = process.env.PORT ?? 3000;

// caminho absoluto da pasta "public" (na raiz do projeto, ao lado de src/),
// assim funciona não importa de qual pasta o bot foi iniciado
const PASTA_PUBLIC = fileURLToPath(new URL('../public', import.meta.url));

export function iniciarServidor(lavalink) {
  const app = express();
  const servidor = createServer(app);
  // CORS: o React em desenvolvimento roda em outra porta (5173). Se o painel der erro de CORS,
  // confira a porta do Vite (o painel/vite.config.js trava em 5173 com strictPort)
  const io = new Server(servidor, { cors: { origin: 'http://localhost:5173' } });

  // arquivos da pasta public ficam acessíveis direto: public/teste.html -> /teste.html
  app.use(express.static(PASTA_PUBLIC));

  // Monta o que o painel precisa ver de um servidor do Discord.
  // Atenção: aqui NÃO pode lançar erro se não houver player, é um estado normal.
  // naCall separa dois estados que têm a mesma fila vazia: "bot fora da call" (a busca do
  // painel não funciona) e "bot na call esperando os 2 minutos" (a busca funciona).
  function montarEstado(guildId) {
    const player = lavalink.getPlayer(guildId);
    if (!player) return { naCall: false, atual: null, proximas: [] };
    return { naCall: true, ...listarFila(player) };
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
      // As ações (remover, pular) usam SÓ este guildId, nunca um que venha junto do pedido:
      // senão qualquer um poderia mexer em qualquer servidor. (Na Etapa 7 o token é validado aqui.)
      // resultados de uma busca feita em OUTRO servidor não valem aqui. No mesmo servidor
      // eles ficam: o painel reemite 'entrar' pra pedir o estado de novo (ex.: depois de um
      // mover recusado), e isso não pode apagar a busca que a pessoa tem aberta na tela.
      if (socket.data.guildId !== guildId) socket.data.resultados = null;
      socket.data.guildId = guildId;
      // quem acabou de entrar recebe o estado atual na hora, sem esperar a próxima mudança
      socket.emit('fila', montarEstado(guildId));
    });

    // Registra uma ação vinda do painel. O front chama socket.emit(nome, dados, resposta)
    // e a "resposta" (acknowledgement) devolve só pra quem pediu:
    // { ok: true } ou { ok: false, erro: 'mensagem pro usuário' }
    // Se executar devolver um objeto, ele vai junto: { resultados } -> { ok: true, resultados }
    function acao(nome, executar) {
      socket.on(nome, async (...args) => {
        // A função de resposta é sempre o ÚLTIMO argumento, se existir. Não dá pra assumir
        // (dados, resposta): num emit('adicionar', callback) sem dados, ela chega como 1º argumento.
        // Sem função de resposta: só não responde, em vez de quebrar.
        const responder = typeof args.at(-1) === 'function' ? args.pop() : () => {};
        const dados = args[0];
        try {
          const retorno = await executar(dados);
          responder({ ...retorno, ok: true });
        } catch (erro) {
          responder({ ok: false, erro: mensagemDeErro(erro) });
        }
      });
    }

    // o player do servidor em que ESTE socket entrou
    // semPlayer: a mensagem muda conforme a ação (pra buscar, o bot precisa estar na call)
    function pegarPlayer(semPlayer = 'Não estou tocando nada') {
      if (!socket.data.guildId) throw new ErroMusica('Entre em um servidor primeiro');
      const player = lavalink.getPlayer(socket.data.guildId);
      if (!player) throw new ErroMusica(semPlayer);
      return player;
    }

    // O painel não sabe em qual canal de voz entrar, então só busca/adiciona com o bot já na call.
    // (Na Etapa 7, o comando que manda o link do painel é quem cria o player.)
    const SEM_CALL = 'Chame o bot na call primeiro com /tocar';
    const MAX_TEXTO_BUSCA = 200;

    // dados: { texto } -> devolve { resultados: [resumos] }
    // As tracks de verdade ficam guardadas AQUI no servidor (socket.data.resultados);
    // o front só aponta qual quer pelo índice. Nunca carregamos algo que venha do cliente
    // (um "encoded" ou uma URL), só o que o próprio servidor mostrou.
    // A memória é liberada sozinha quando o socket desconecta.
    // TODO (Etapa 7): limitar a UMA busca em andamento por socket. O front já impede duas ao
    //   mesmo tempo, mas o servidor não; com o link nas mãos dos amigos, alguém pode disparar
    //   várias (de propósito ou por um script), e bloqueio de IP pelo YouTube é o risco nº 1 do
    //   projeto. Hoje tudo roda em 127.0.0.1, então ainda não importa.
    acao('buscar', async (dados) => {
      const texto = typeof dados?.texto === 'string' ? dados.texto.trim() : '';
      if (!texto) throw new ErroMusica('Digite o que quer buscar');
      if (texto.length > MAX_TEXTO_BUSCA) {
        throw new ErroMusica(`Busca muito longa (máximo ${MAX_TEXTO_BUSCA} caracteres)`);
      }

      // requester do painel: por ora genérico; na Etapa 7, com login, vira o nome real
      const tracks = await buscar(pegarPlayer(SEM_CALL), texto, { username: 'painel' });
      socket.data.resultados = tracks;
      return { resultados: tracks.map(resumirMusica) };
    });

    // dados: { indice, id } -> posição na lista de resultados (começa em 0) e id do resultado visto
    acao('adicionar', async (dados) => {
      if (!Number.isInteger(dados?.indice) || typeof dados.id !== 'string') {
        throw new ErroMusica('Pedido inválido');
      }
      if (!socket.data.resultados) throw new ErroMusica('Faça uma busca primeiro');
      const track = socket.data.resultados[dados.indice];
      if (!track) throw new ErroMusica('Os resultados mudaram, busque de novo');
      // ex.: a pessoa buscou de novo e clicou num item da lista antiga, que ainda estava na tela
      // (resultado de busca não tem uid: aqui a conferência é pelo id da música)
      conferirId(track, dados.id);

      await adicionar(pegarPlayer(SEM_CALL), track);
      // a lib não emite evento quando algo entra na fila: avisa todo mundo na mão
      // (se nada estava tocando, o trackStart logo em seguida avisa de novo, sem problema)
      notificar(socket.data.guildId);
    });

    // Nas ações da fila, o painel manda o uid da ENTRADA que está vendo (não o id da música):
    // assim, com a mesma música duas vezes na fila, a conferência sabe qual das duas é.

    // dados: { posicao, uid } -> posição na lista de próximas (começa em 0) e uid da entrada vista
    acao('remover', async (dados) => {
      if (!Number.isInteger(dados?.posicao) || typeof dados.uid !== 'string') {
        throw new ErroMusica('Pedido inválido');
      }
      await remover(pegarPlayer(), dados.posicao, dados.uid);
      // remover não gera evento na lib: avisa todo mundo na mão
      notificar(socket.data.guildId);
    });

    // dados: { uid } -> uid da música atual que a pessoa está vendo
    acao('pular', async (dados) => {
      if (typeof dados?.uid !== 'string') throw new ErroMusica('Pedido inválido');
      await pular(pegarPlayer(), dados.uid);
      // sem notificar aqui: quem avisa é o trackStart (próxima música) ou o queueEnd (era a última)
    });

    // dados: { de, para, uid } -> posições na lista de próximas (começam em 0) e uid da entrada arrastada
    acao('mover', async (dados) => {
      if (
        !Number.isInteger(dados?.de) ||
        !Number.isInteger(dados.para) ||
        typeof dados.uid !== 'string'
      ) {
        throw new ErroMusica('Pedido inválido');
      }
      await mover(pegarPlayer(), dados.de, dados.para, dados.uid);
      // mover não gera evento na lib: avisa todo mundo na mão
      // (quem arrastou já mostrou a ordem nova antes, e este 'fila' só confirma)
      notificar(socket.data.guildId);
    });
  });

  // envia o estado atual para TODOS os sockets na sala do guildId
  function notificar(guildId) {
    io.to(guildId).emit('fila', montarEstado(guildId));
  }

  servidor.listen(PORTA, '127.0.0.1', () => console.log(`Painel em http://localhost:${PORTA}`));
  return { notificar };
}
