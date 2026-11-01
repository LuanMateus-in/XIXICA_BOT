import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  ErroMusica, adicionar, buscar, conferirId, listarFila, mensagemDeErro, mover, pular, remover,
  resumirMusica,
} from './musica.js';
import { validarSessao } from './sessoes.js';

const PORTA = process.env.PORT ?? 3000;

// o build do React (npm run build dentro de painel/). Caminho absoluto a partir deste arquivo,
// assim funciona não importa de qual pasta o bot foi iniciado
const PASTA_PAINEL = fileURLToPath(new URL('../painel/dist', import.meta.url));

export function iniciarServidor(lavalink) {
  const app = express();
  const servidor = createServer(app);
  // Sem CORS: a página e o socket vêm do MESMO endereço. Em produção o Express serve o build;
  // em desenvolvimento o Vite (5173) repassa o /socket.io pra cá (proxy no painel/vite.config.js).
  const io = new Server(servidor);

  // o painel pronto: localhost:3000/ -> painel/dist/index.html
  app.use(express.static(PASTA_PAINEL));
  if (!existsSync(PASTA_PAINEL)) {
    console.warn('Painel sem build: rode "npm run build" dentro de painel/ (ou use o "npm run dev" dele)');
  }

  // Monta o que o painel precisa ver de um servidor do Discord.
  // Atenção: aqui NÃO pode lançar erro se não houver player, é um estado normal.
  // naCall separa dois estados que têm a mesma fila vazia: "bot fora da call" (a busca do
  // painel não funciona) e "bot na call esperando os 2 minutos" (a busca funciona).
  function montarEstado(guildId) {
    const player = lavalink.getPlayer(guildId);
    if (!player) return { naCall: false, atual: null, proximas: [] };
    return { naCall: true, ...listarFila(player) };
  }

  // Middleware: roda ANTES de a conexão existir (e a cada reconexão).
  // O front manda o token do link em io({ auth: { token } }). Token inválido ou vencido:
  // a conexão é recusada e nenhum estado vaza. Válido: o socket já nasce sabendo em qual
  // servidor do Discord está e quem é. O guildId nunca vem do cliente.
  io.use((socket, next) => {
    const sessao = validarSessao(socket.handshake.auth?.token);
    if (!sessao) {
      // a mensagem chega no front (connect_error); o data.sessao diz que é problema do link,
      // e não do bot fora do ar
      const erro = new Error('Link inválido ou expirado, use /painel de novo no Discord');
      erro.data = { sessao: 'invalida' };
      return next(erro);
    }
    socket.data.guildId = sessao.guildId;
    // no formato do "pedida por" (o mesmo que o /tocar usa)
    socket.data.usuario = { id: sessao.userId, username: sessao.nome };
    next();
  });

  io.on('connection', (socket) => {
    // entra direto na sala do seu servidor e já recebe o estado atual
    socket.join(socket.data.guildId);
    socket.emit('fila', montarEstado(socket.data.guildId));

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

    // o player do servidor desta sessão
    // semPlayer: a mensagem muda conforme a ação (pra buscar, o bot precisa estar na call)
    function pegarPlayer(semPlayer = 'Não estou tocando nada') {
      const player = lavalink.getPlayer(socket.data.guildId);
      if (!player) throw new ErroMusica(semPlayer);
      return player;
    }

    // O painel não sabe em qual canal de voz entrar: quem coloca o bot na call é o Discord
    const SEM_CALL = 'Chame o bot na call com /painel ou /tocar no Discord';
    const MAX_TEXTO_BUSCA = 200;

    // Devolve o estado atual só pra quem pediu (pelo acknowledgement).
    // O painel usa pra se corrigir quando uma ação otimista é recusada (ex.: mover).
    acao('estado', () => ({ estado: montarEstado(socket.data.guildId) }));

    // dados: { texto } -> devolve { resultados: [resumos] }
    // As tracks de verdade ficam guardadas AQUI no servidor (socket.data.resultados);
    // o front só aponta qual quer pelo índice. Nunca carregamos algo que venha do cliente
    // (um "encoded" ou uma URL), só o que o próprio servidor mostrou.
    // A memória é liberada sozinha quando o socket desconecta.
    acao('buscar', async (dados) => {
      const texto = typeof dados?.texto === 'string' ? dados.texto.trim() : '';
      if (!texto) throw new ErroMusica('Digite o que quer buscar');
      if (texto.length > MAX_TEXTO_BUSCA) {
        throw new ErroMusica(`Busca muito longa (máximo ${MAX_TEXTO_BUSCA} caracteres)`);
      }
      // UMA busca em andamento por socket. O front já impede duas ao mesmo tempo, mas o
      // servidor não pode confiar nisso: alguém com o link (ou um script) poderia disparar
      // várias, e bloqueio de IP pelo YouTube é o risco nº 1 do projeto.
      if (socket.data.buscando) throw new ErroMusica('Espere a busca anterior terminar');

      socket.data.buscando = true;
      try {
        // requester = quem está com o link: o "pedida por" mostra o nome real
        const tracks = await buscar(pegarPlayer(SEM_CALL), texto, socket.data.usuario);
        socket.data.resultados = tracks;
        return { resultados: tracks.map(resumirMusica) };
      } finally {
        // finally: libera mesmo se a busca der erro (senão o socket ficaria travado pra sempre)
        socket.data.buscando = false;
      }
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
