import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  ErroMusica, MAX_POR_PLAYLIST, adicionar, adicionarVarias, buscar, conferirId, continuar,
  QUEM_RADIO, embaralhar, listarFila, mensagemDeErro, mover, pausar, posicionar, remover, repetir,
  resumirMusica,
} from './musica.js';
import { aplicarModo } from './eventos.js';
import { PERIODOS, acharNoHistorico, resumirHistorico } from './historico.js';
import { MODOS, lerModos } from './preferencias.js';
import { estadoDaVotacao, pedirPulo } from './votacao.js';
import { COOKIE_SESSAO, lerCookie, registrarRotasDeLogin } from './auth.js';
import { validarSessao } from './sessoes.js';

const PORTA = process.env.PORT ?? 3000;

// o build do React (npm run build dentro de painel/). Caminho absoluto a partir deste arquivo,
// assim funciona não importa de qual pasta o bot foi iniciado
// (PASTA_PAINEL no ambiente: só pros testes servirem um build de outra pasta)
const PASTA_PAINEL = process.env.PASTA_PAINEL ?? fileURLToPath(new URL('../painel/dist', import.meta.url));

// As piadas internas: temas especiais que só quem hospeda conhece (ver painel/src/temas.js e o
// temas.example.json). Ficam na pasta temas/ da raiz do projeto, fora do git: o temas.json e as
// imagens de fundo que ele usa.
// PASTA_TEMAS: só pros testes usarem outra pasta.
const PASTA_TEMAS = process.env.PASTA_TEMAS ?? fileURLToPath(new URL('../temas', import.meta.url));
const ARQUIVO_TEMAS = `${PASTA_TEMAS}/temas.json`;
const CAMPOS_TEXTO = ['titulo', 'tocandoAgora', 'aba'];
// imagem de fundo: só um nome de arquivo simples, de imagem, dentro da pasta temas/
const NOME_DE_IMAGEM = /^[\w.-]+\.(jpe?g|png|gif|webp)$/i;

// Lê o temas.json a cada conexão (dá pra editar sem reiniciar o bot: é só recarregar o painel).
// Confere o formato e joga fora o que estiver estranho: um erro no arquivo não derruba o painel,
// no máximo aquele tema não aparece (e o motivo vai pro terminal).
function lerTemasPrivados() {
  if (!existsSync(ARQUIVO_TEMAS)) return [];
  let lidos;
  try {
    lidos = JSON.parse(readFileSync(ARQUIVO_TEMAS, 'utf8')).temas;
  } catch (erro) {
    console.warn(`temas.json com erro (${erro.message}): os temas especiais dele ficam desligados`);
    return [];
  }
  if (!Array.isArray(lidos)) return [];

  const textoCurto = (valor) => (typeof valor === 'string' ? valor.slice(0, 200) : undefined);
  const listaDeTextos = (valor) => (Array.isArray(valor) ? valor.filter((v) => typeof v === 'string').slice(0, 50) : []);
  return lidos
    .filter((tema) => tema && typeof tema === 'object')
    .map((tema) => ({
      nome: textoCurto(tema.nome),
      gatilho: { ids: listaDeTextos(tema.gatilho?.ids), palavras: listaDeTextos(tema.gatilho?.palavras) },
      estilo: textoCurto(tema.estilo) ?? 'zoeira',
      textos: {
        ...Object.fromEntries(CAMPOS_TEXTO.map((campo) => [campo, textoCurto(tema.textos?.[campo])]).filter(([, v]) => v)),
        // a faixa do topo: uma frase, ou várias (passam uma depois da outra)
        faixa: (Array.isArray(tema.textos?.faixa) ? tema.textos.faixa : [tema.textos?.faixa])
          .map(textoCurto)
          .filter(Boolean)
          .slice(0, 20),
      },
      emojis: listaDeTextos(tema.emojis).slice(0, 12),
      fundo: NOME_DE_IMAGEM.test(tema.fundo ?? '') ? tema.fundo : undefined,
      // só variáveis de cor do painel ("--algo"), com valores simples (sem ";", "{" ou "}")
      cores: Object.fromEntries(
        Object.entries(tema.cores ?? {}).filter(
          ([nome, valor]) => /^--[a-z0-9-]+$/i.test(nome) && typeof valor === 'string' && !/[;{}]/.test(valor),
        ),
      ),
    }))
    .filter((tema) => tema.gatilho.ids.length || tema.gatilho.palavras.length);
}

// O que depende do client do Discord vem pronto do index.js:
//   localizarUsuario(userId) -> { guildId, nome } | null: em qual call do bot a pessoa está
//   ouvintes(guildId)        -> ids de quem está na call do bot (sem bots)
//   fotoDoBot()              -> endereço da foto de perfil do bot (ou null, antes de ele ficar online)
export function iniciarServidor(lavalink, { localizarUsuario, ouvintes, fotoDoBot }) {
  const app = express();
  const servidor = createServer(app);
  // Sem CORS: a página e o socket vêm do MESMO endereço. Em produção o Express serve o build;
  // em desenvolvimento o Vite (5173) repassa o /socket.io pra cá (proxy no painel/vite.config.js).
  const io = new Server(servidor);

  // Cabeçalhos de segurança em toda resposta:
  // - sem o "X-Powered-By: Express" (não precisa anunciar o que roda aqui);
  // - frame-ancestors / X-Frame-Options: nenhum outro site pode embutir o painel numa moldura
  //   invisível e fazer a pessoa clicar em "pular" sem saber (clickjacking);
  // - nosniff: o navegador não "adivinha" o tipo de um arquivo (uma imagem vira script);
  // - same-origin: os links pra fora (YouTube, Discord) não levam o endereço do painel junto.
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // login com o Discord: /auth/login, /auth/callback, /auth/eu, /auth/sair (ver auth.js)
  registrarRotasDeLogin(app);

  // ícone da aba do painel = a foto do bot no Discord (trocou a foto lá, muda aqui também)
  app.get('/icone.png', (_req, res) => {
    const foto = fotoDoBot();
    if (!foto) return res.sendStatus(404);
    res.redirect(foto);
  });

  // As imagens de fundo dos temas (pasta temas/). Como as piadas, só pra quem entrou com o
  // Discord: quem só tem o link do painel não consegue ver.
  app.get('/temas/:arquivo', (req, res) => {
    const logado = validarSessao(lerCookie(req.headers.cookie, COOKIE_SESSAO));
    if (!logado) return res.sendStatus(401);
    if (!NOME_DE_IMAGEM.test(req.params.arquivo)) return res.sendStatus(404);
    res.sendFile(req.params.arquivo, { root: PASTA_TEMAS }, (erro) => {
      if (erro && !res.headersSent) res.sendStatus(404);
    });
  });

  // O painel pronto: localhost:3000/ -> painel/dist/index.html.
  // Cache: os arquivos de assets/ têm um código no nome que muda a cada build, então o navegador
  // pode guardar pra sempre. O index.html não: ele diz QUAIS assets usar, e um index.html velho
  // guardado apontaria pra arquivos que o build novo apagou (a página carregaria vazia).
  app.use(
    express.static(PASTA_PAINEL, {
      setHeaders(res, caminho) {
        if (caminho.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
        else if (/[\\/]assets[\\/]/.test(caminho)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  if (!existsSync(PASTA_PAINEL)) {
    console.warn('Painel sem build: rode "npm run build" dentro de painel/ (ou use o "npm run dev" dele)');
  }
  // Sem build (ele falhou, ou nunca foi feito): uma página explicando, em vez do "Cannot GET /"
  app.get('/', (_req, res) => {
    res.status(503).type('html').send(
      '<!doctype html><meta charset="utf-8"><title>XIXICA</title>' +
        '<body style="font: 17px/1.5 Georgia, serif; max-width: 560px; margin: 80px auto; padding: 0 20px; text-align: center">' +
        '<h1 style="font-weight: 400">O painel ainda não foi gerado</h1>' +
        '<p>Quem hospeda o XIXICA: desligue e ligue de novo (o build do painel é feito ao ligar) ' +
        'e veja se a janela mostra algum erro. Se continuar, rode <code>npm run diagnostico</code>.</p>',
    );
  });

  // Monta o que o painel precisa ver de um servidor do Discord.
  // Atenção: aqui NÃO pode lançar erro se não houver player, é um estado normal.
  // naCall separa dois estados que têm a mesma fila vazia: "bot fora da call" (a busca do
  // painel não funciona) e "bot na call esperando os 10 minutos" (a busca funciona).
  function montarEstado(guildId) {
    const player = lavalink.getPlayer(guildId);
    // os modos da call (fila justa, votação, rádio) valem mesmo com o bot fora da call
    const modos = lerModos(guildId);
    if (!player) {
      return { naCall: false, atual: null, proximas: [], pausado: false, posicao: 0, repetir: 'off', modos, ouvintes: 0, votacao: null };
    }
    // ouvintes: quantas pessoas estão na call (o painel usa pra saber se pular vira votação);
    // votacao: quem já votou pra pular a música atual e quantos votos precisa, ou null
    const naCall = ouvintes(guildId);
    return {
      naCall: true,
      ...listarFila(player),
      modos,
      ouvintes: naCall.length,
      votacao: estadoDaVotacao(player, naCall),
    };
  }

  // recusa a conexão com uma mensagem pro front e um motivo pra ele saber o que mostrar
  // (o data chega junto no connect_error; sem data = bot fora do ar, erro de rede)
  function recusar(next, mensagem, motivo) {
    const erro = new Error(mensagem);
    erro.data = { motivo };
    next(erro);
  }

  // Middleware: roda ANTES de a conexão existir (e a cada reconexão). Duas perguntas:
  // 1. Quem é você? A sessão do login (cookie). Página e socket têm a mesma origem, então
  //    o navegador manda o cookie no handshake sozinho.
  // 2. O que você pode fazer? Estar na call do bot. Daí sai em qual servidor do Discord o
  //    socket vai entrar: o guildId nunca vem do cliente.
  io.use((socket, next) => {
    const token = lerCookie(socket.handshake.headers.cookie, COOKIE_SESSAO);
    const sessao = validarSessao(token);
    if (!sessao) return recusar(next, 'Entre com o Discord para usar o painel', 'login');

    const lugar = localizarUsuario(sessao.userId);
    if (!lugar) return recusar(next, 'Entre na call do bot para usar o painel', 'call');

    socket.data.token = token; // pra conferir de novo a cada ação (logout em outra aba)
    socket.data.userId = sessao.userId;
    socket.data.guildId = lugar.guildId;
    // no formato do "pedida por": o apelido neste servidor, igual ao do /tocar
    socket.data.usuario = { id: sessao.userId, username: lugar.nome ?? sessao.nome };
    next();
  });

  // A autorização vale a cada ação, não só na entrada: a pessoa pode sair da call (ou deslogar
  // em outra aba) com o painel aberto. Lança ErroMusica se não pode mais.
  function conferirAcesso(socket) {
    if (!validarSessao(socket.data.token)) {
      throw new ErroMusica('Sua sessão acabou, recarregue a página e entre de novo');
    }
    // Sem player neste servidor, não há call pra conferir: a ação segue e falha com a
    // mensagem própria dela ("Chame o bot na call..."), que explica melhor o que aconteceu.
    if (!lavalink.getPlayer(socket.data.guildId)) return;

    const lugar = localizarUsuario(socket.data.userId);
    if (lugar?.guildId !== socket.data.guildId) {
      throw new ErroMusica('Você não está mais na call do bot');
    }
    // o apelido pode ter mudado desde que conectou
    if (lugar.nome) socket.data.usuario.username = lugar.nome;
  }

  io.on('connection', (socket) => {
    // entra direto na sala do seu servidor e já recebe o estado atual
    socket.join(socket.data.guildId);
    socket.emit('fila', montarEstado(socket.data.guildId));
    // as piadas internas só vão pra quem passou pelo login (quem só tem o link não vê)
    socket.emit('temas', lerTemasPrivados());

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
          conferirAcesso(socket); // antes de QUALQUER ação: continua logado e na call?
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

    // Fila cheia no modo justo: a música de quem tinha mais saiu pra dar a vaga (ver
    // cederVaga). Todo mundo fica sabendo, principalmente o dono da música que saiu.
    function avisarSeCedeu(musica) {
      if (!musica.cedeu) return;
      avisar(socket.data.guildId, `A fila estava cheia: "${musica.cedeu.titulo}" (de ${musica.cedeu.pedidoPor}) saiu pra dar a vez`);
    }

    // O painel não sabe em qual canal de voz entrar: quem coloca o bot na call é o Discord
    const SEM_CALL = 'Chame o bot na call com /tocar no Discord';
    const MAX_TEXTO_BUSCA = 200;

    // Devolve o estado atual só pra quem pediu (pelo acknowledgement).
    // O painel usa pra se corrigir quando uma ação otimista é recusada (ex.: mover).
    acao('estado', () => ({ estado: montarEstado(socket.data.guildId) }));

    // A última busca deste socket. As tracks de verdade ficam guardadas AQUI no servidor;
    // o front só aponta o que quer. Nunca carregamos algo que venha do cliente
    // (um "encoded" ou uma URL), só o que o próprio servidor mostrou.
    // A memória é liberada sozinha quando o socket desconecta.
    //   idBusca  -> cada busca ganha um novo; toda ação sobre o resultado manda o idBusca que
    //               a tela está mostrando, e o servidor recusa se não for o da última busca
    //               (ex.: a pessoa buscou de novo e clicou na lista velha). Vale pra itens e playlist.
    //   itens    -> o que dá pra adicionar um a um pelo índice: os resultados de uma busca por
    //               texto, ou só a faixa selecionada de um link de vídeo dentro de playlist
    //   playlist -> { nome, tracks } quando o link era de playlist; senão null
    function respostaDaBusca(resultado) {
      const idBusca = randomUUID();
      if (resultado.tipo === 'busca') {
        socket.data.busca = { idBusca, itens: resultado.tracks, playlist: null };
        return { tipo: 'busca', idBusca, resultados: resultado.tracks.map(resumirMusica) };
      }
      const { nome, capa, tracks, selecionada } = resultado;
      socket.data.busca = { idBusca, itens: selecionada ? [selecionada] : [], playlist: { nome, tracks } };
      return {
        tipo: 'playlist',
        idBusca,
        playlist: {
          nome,
          capa,
          total: tracks.length,
          vaoEntrar: Math.min(tracks.length, MAX_POR_PLAYLIST), // o painel mostra no botão
          primeiras: tracks.slice(0, 5).map(resumirMusica),    // prévia do que vai entrar
          // "só esta música": é o item 0 desta busca (adicionar com indice 0)
          selecionada: selecionada ? resumirMusica(selecionada) : null,
        },
      };
    }

    // confere se o pedido é sobre a ÚLTIMA busca deste socket
    function pegarBusca(idBusca) {
      if (!socket.data.busca) throw new ErroMusica('Faça uma busca primeiro');
      if (idBusca !== socket.data.busca.idBusca) throw new ErroMusica('Os resultados mudaram, busque de novo');
      return socket.data.busca;
    }

    // dados: { texto } -> devolve { tipo: 'busca', idBusca, resultados } ou { tipo: 'playlist', idBusca, playlist }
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
        const resultado = await buscar(pegarPlayer(SEM_CALL), texto, socket.data.usuario);
        return respostaDaBusca(resultado);
      } finally {
        // finally: libera mesmo se a busca der erro (senão o socket ficaria travado pra sempre)
        socket.data.buscando = false;
      }
    });

    // dados: { idBusca, indice, id } -> a busca que a tela mostra, a posição do item (começa em 0)
    // e o id da música vista. Serve pros resultados de texto E pro "só esta música" de uma
    // playlist (a faixa selecionada é o item 0 dessa busca).
    acao('adicionar', async (dados) => {
      if (
        typeof dados?.idBusca !== 'string' ||
        !Number.isInteger(dados.indice) ||
        typeof dados.id !== 'string'
      ) {
        throw new ErroMusica('Pedido inválido');
      }
      const track = pegarBusca(dados.idBusca).itens[dados.indice];
      if (!track) throw new ErroMusica('Os resultados mudaram, busque de novo');
      // o idBusca já garante que é a mesma busca; o id confere o item (defesa extra, custa nada)
      conferirId(track, dados.id);

      const musica = await adicionar(pegarPlayer(SEM_CALL), track);
      avisarSeCedeu(musica);
      // a lib não emite evento quando algo entra na fila: avisa todo mundo na mão
      // (se nada estava tocando, o trackStart logo em seguida avisa de novo, sem problema)
      notificar(socket.data.guildId);
      // posicao: onde a música ficou (com a fila justa, não é no fim); 0 = já começou a tocar
      return { posicao: musica.posicao };
    });

    // dados: { idBusca } -> devolve { adicionadas, total }
    // total > adicionadas = a playlist foi cortada (limite por playlist ou fila cheia)
    acao('adicionarPlaylist', async (dados) => {
      if (typeof dados?.idBusca !== 'string') throw new ErroMusica('Pedido inválido');
      const busca = pegarBusca(dados.idBusca);
      if (!busca.playlist) throw new ErroMusica('Essa busca não é uma playlist');

      const { adicionadas, total } = await adicionarVarias(pegarPlayer(SEM_CALL), busca.playlist.tracks);
      // A busca é "consumida": um 2º clique (ou o mesmo pedido repetido) recebe "busque de novo"
      // em vez de importar a playlist inteira duas vezes.
      socket.data.busca = null;
      // uma notificação só, pra playlist inteira (adicionarVarias faz um queue.add só)
      notificar(socket.data.guildId);
      return { adicionadas, total };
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
    // Com mais de 2 pessoas na call, o pedido pode virar um voto (ver votacao.js).
    // Devolve { pulou: true } ou { pulou: false, votos, necessarios }.
    acao('pular', async (dados) => {
      if (typeof dados?.uid !== 'string') throw new ErroMusica('Pedido inválido');
      const { guildId, userId } = socket.data;
      const resultado = await pedirPulo(pegarPlayer(), userId, ouvintes(guildId), dados.uid);
      // pulou: sem notificar aqui, quem avisa é o trackStart (próxima música) ou o queueEnd (era a última)
      if (resultado.pulou) return { pulou: true };
      // virou voto: todo mundo vê a contagem nova
      notificar(guildId);
      return { pulou: false, votos: resultado.votos, necessarios: resultado.necessarios };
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
      const { ajustada } = await mover(pegarPlayer(), dados.de, dados.para, dados.uid);
      // mover não gera evento na lib: avisa todo mundo na mão
      // (quem arrastou já mostrou a ordem nova antes, e este 'fila' só confirma)
      notificar(socket.data.guildId);
      // ajustada: com a fila justa, a música foi pro lugar de quem pediu, não onde foi solta
      return { ajustada };
    });

    // Daqui pra baixo, nenhuma ação gera evento que o bot escute: todas avisam na mão.
    // (O estado leva a posição da música, então todo mundo acerta a barra junto.)

    // dados: { uid } -> uid da música atual que a pessoa está vendo
    // Pausar e continuar são ações separadas (e não um "alternar"): se dois amigos clicam
    // juntos em "pausar", a música fica pausada, em vez de pausar e despausar.
    acao('pausar', async (dados) => {
      if (typeof dados?.uid !== 'string') throw new ErroMusica('Pedido inválido');
      await pausar(pegarPlayer(), dados.uid);
      notificar(socket.data.guildId);
    });

    acao('continuar', async (dados) => {
      if (typeof dados?.uid !== 'string') throw new ErroMusica('Pedido inválido');
      await continuar(pegarPlayer(), dados.uid);
      notificar(socket.data.guildId);
    });

    // dados: { uid, posicao } -> uid da música atual e o ponto (em ms) pra onde ir
    acao('posicionar', async (dados) => {
      if (typeof dados?.uid !== 'string' || !Number.isFinite(dados.posicao)) {
        throw new ErroMusica('Pedido inválido');
      }
      await posicionar(pegarPlayer(), dados.posicao, dados.uid);
      notificar(socket.data.guildId);
    });

    acao('embaralhar', async () => {
      await embaralhar(pegarPlayer());
      notificar(socket.data.guildId);
    });

    // dados: { modo } -> 'off', 'queue' ou 'track'
    acao('repetir', async (dados) => {
      await repetir(pegarPlayer(), dados?.modo);
      notificar(socket.data.guildId);
    });

    // ---------- modos da call, retrospectiva ----------

    // dados: { modo, ligado } -> liga ou desliga a fila justa, a votação ou a rádio (preferencias.js)
    acao('modo', async (dados) => {
      if (!Object.hasOwn(MODOS, dados?.modo ?? '') || typeof dados.ligado !== 'boolean') {
        throw new ErroMusica('Pedido inválido');
      }
      const { guildId, usuario } = socket.data;
      await aplicarModo(lavalink, guildId, dados.modo, dados.ligado, ouvintes(guildId));
      // os modos mudam as regras da call pra todo mundo: os OUTROS ficam sabendo quem mudou
      // (quem mudou já viu o botão virar)
      socket.to(guildId).emit('aviso', `${usuario.username} ${dados.ligado ? 'ligou' : 'desligou'}: ${MODOS[dados.modo].nome}`);
      notificar(guildId);
    });

    // dados: { periodo } -> 'call' (esta call), 'semana' ou 'tudo'. Devolve { resumo } (historico.js)
    acao('historico', (dados) => {
      const periodo = PERIODOS.includes(dados?.periodo) ? dados.periodo : 'call';
      const { guildId } = socket.data;
      // "esta call" = a sessão do player de agora (sem player: a última call que teve música)
      const sessao = lavalink.getPlayer(guildId)?.getData('sessao');
      return { resumo: resumirHistorico(guildId, { periodo, sessao, idRadio: QUEM_RADIO.id }) };
    });

    // dados: { id } -> o código de uma entrada do histórico. Busca a música de novo pelo link
    // guardado e põe na fila, em nome de quem clicou. Devolve { titulo, posicao }.
    acao('tocarDeNovo', async (dados) => {
      if (typeof dados?.id !== 'string') throw new ErroMusica('Pedido inválido');
      const entrada = acharNoHistorico(socket.data.guildId, dados.id);
      if (!entrada?.musica.uri) throw new ErroMusica('Não achei essa música no histórico');
      // é uma busca no YouTube como as outras: vale a mesma trava de uma por vez
      if (socket.data.buscando) throw new ErroMusica('Espere a busca anterior terminar');

      socket.data.buscando = true;
      try {
        const player = pegarPlayer(SEM_CALL);
        const resultado = await buscar(player, entrada.musica.uri, socket.data.usuario);
        const track = resultado.tipo === 'playlist' ? resultado.selecionada ?? resultado.tracks[0] : resultado.tracks[0];
        const musica = await adicionar(player, track);
        avisarSeCedeu(musica);
        notificar(socket.data.guildId);
        return { titulo: musica.titulo, posicao: musica.posicao };
      } finally {
        socket.data.buscando = false;
      }
    });
  });

  // ESTADO: envia a fila atual para TODOS os sockets na sala do guildId.
  // O painel substitui o que mostra por ela.
  function notificar(guildId) {
    io.to(guildId).emit('fila', montarEstado(guildId));
  }

  // ACONTECIMENTO: um aviso pra todo mundo na sala, que aparece e some (ex.: "não consegui
  // tocar X"). Evento separado do 'fila': não muda o estado, só informa.
  function avisar(guildId, mensagem) {
    io.to(guildId).emit('aviso', mensagem);
  }

  servidor.listen(PORTA, '127.0.0.1', () => console.log(`Painel em http://localhost:${PORTA}`));
  return { notificar, avisar };
}
