// Camada de lógica da música: fila e player.
// Não sabe nada de Discord (nada de interaction.reply aqui): devolve dados ou lança erro,
// e quem chamou (slash command ou, depois, o site) decide como responder.

// Erro "esperado", com mensagem pronta pra mostrar ao usuário (ex.: "a fila está vazia").
// Erros de outro tipo são bugs ou falhas inesperadas.
export class ErroMusica extends Error {}

// Transforma um erro na mensagem que o usuário vai ver (no Discord ou no painel).
// ErroMusica é esperado (ex.: fila vazia): mostra a mensagem dele.
// Qualquer outro erro é inesperado: loga no terminal e devolve uma mensagem genérica.
export function mensagemDeErro(erro) {
  if (erro instanceof ErroMusica) return erro.message;
  console.error(erro);
  return 'Deu erro ao executar esse comando 😕';
}

// quantos resultados a busca devolve (um link de playlist pode trazer dezenas de faixas)
const MAX_RESULTADOS = 10;

// converte uma track da lib em dados simples (o que o Discord e o site precisam mostrar)
export function resumirMusica(track) {
  return {
    id: track.info.identifier,    // id curto da música (no YouTube, o id do vídeo)
    capa: track.info.artworkUrl ?? null, // imagem da música (pode não existir)
    titulo: track.info.title,
    autor: track.info.author,
    duracao: track.info.duration, // em milissegundos (numa live vem um número enorme, sem sentido)
    aoVivo: track.info.isStream,  // transmissão ao vivo: mostrar "AO VIVO" no lugar da duração
    pedidoPor: track.requester?.username ?? 'desconhecido',
  };
}

// confere se a posição existe no array de próximas (posição começa em 0)
function validarPosicao(player, posicao) {
  const total = player.queue.tracks.length;
  if (!Number.isInteger(posicao) || posicao < 0 || posicao >= total) {
    throw new ErroMusica(
      total === 0 ? 'A fila está vazia' : `Posição inválida: a fila tem ${total} música(s)`,
    );
  }
}

// Evita mexer na música errada quando duas pessoas usam o painel ao mesmo tempo:
// quem pede manda o id da música que está VENDO; se não for a mesma que está no servidor,
// a tela dela estava desatualizada. idEsperado undefined = não conferir (ex.: comandos do Discord).
// Limitação aceita: se a mesma música estiver duas vezes seguidas (mesmo id), um pedido de
// tela desatualizada passa na conferência. Não causa estrago real, então não vale complicar.
// mensagem: muda conforme o que estava desatualizado (a fila, os resultados da busca...)
export function conferirId(track, idEsperado, mensagem = 'A fila mudou, tente de novo') {
  if (idEsperado !== undefined && track.info.identifier !== idEsperado) {
    throw new ErroMusica(mensagem);
  }
}

// Busca no YouTube. Devolve até MAX_RESULTADOS tracks da lib (não os resumos):
// quem chama decide qual usar (o /tocar pega a primeira; o painel deixa a pessoa escolher).
// requester: quem pediu (vira o "pedida por")
export async function buscar(player, texto, requester) {
  const resultado = await player.search({ query: texto, source: 'ytsearch' }, requester);
  // loadType: 'search' (achou), 'empty' (busca sem resultado) ou 'error' (o YouTube/Lavalink
  // falhou, ex.: bloqueio). São problemas diferentes: o 'error' vai pro terminal com o motivo,
  // pra dar pra saber se o problema é nosso ou do YouTube.
  if (resultado.loadType === 'error') {
    // a exception traz o stack trace inteiro do Java (100+ linhas); o motivo de verdade
    // está só em algumas: "Caused by: ..." e "Client [WEB] failed: Video unavailable"
    const { message, causeStackTrace = '' } = resultado.exception ?? {};
    const motivos = causeStackTrace.split(/\r?\n/).filter((linha) => /^Caused by:|failed:/.test(linha));
    console.error(`Busca falhou no Lavalink (${JSON.stringify(texto)}): ${message}`);
    if (motivos.length) console.error('  ' + motivos.join('\n  '));
    throw new ErroMusica('O YouTube recusou a busca, tente de novo daqui a pouco');
  }
  if (!resultado.tracks.length) throw new ErroMusica(`Não encontrei nada para "${texto}"`);
  return resultado.tracks.slice(0, MAX_RESULTADOS);
}

// Coloca a música no fim da fila e, se nada estiver tocando, começa a tocar.
// Devolve o resumo da música adicionada.
export async function adicionar(player, track) {
  await player.queue.add(track);
  // Por que queue.current e não player.playing: o play() preenche queue.current na hora,
  // mas playing só vira true quando o trackStart chega. Se dois pedidos chegarem nesse
  // intervalo, os dois veriam !playing e chamariam play() duas vezes. Com queue.current
  // o segundo já vê a música do primeiro e só deixa a sua na fila.
  if (!player.queue.current) {
    await player.play();
  }
  return resumirMusica(track);
}

// Pula a música atual. Devolve os dados da música que foi pulada.
export async function pular(player, idEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  // ex.: dois amigos clicam em "Pular" juntos: sem isso, pulariam duas músicas
  conferirId(atual, idEsperado);

  if (player.queue.tracks.length > 0) {
    await player.skip();
  } else {
    // skip() lança erro com a fila vazia; stopPlaying para a música sem destruir o player
    await player.stopPlaying();
  }

  return resumirMusica(atual);
}

// Devolve { atual, proximas } com dados simples. atual é null se nada estiver tocando.
export function listarFila(player) {
  const atual = player.queue.current;
  return {
    atual: atual ? resumirMusica(atual) : null,
    proximas: player.queue.tracks.map(resumirMusica),
  };
}

// Remove a música na posição indicada (começa em 0). Devolve os dados da música removida.
// idEsperado (opcional): id da música que quem pediu vê nessa posição.
export async function remover(player, posicao, idEsperado) {
  // ordem: validar (a posição existe?) -> conferir (é a música certa?) -> remover
  validarPosicao(player, posicao);
  const track = player.queue.tracks[posicao];
  conferirId(track, idEsperado);
  await player.queue.remove(posicao);
  return resumirMusica(track);
}

// Move uma música de uma posição para outra (as duas começam em 0).
// Devolve os dados da música movida.
// TODO (Etapa 6C): receber idEsperado, igual ao remover. Arrastar no painel sofre da mesma
//   corrida, só que com dois índices (de e para). O id a conferir é o da música arrastada (a do "de").
export async function mover(player, de, para) {
  validarPosicao(player, de);
  validarPosicao(player, para);

  // pega a música antes de mexer na fila (não depende do retorno do splice da lib,
  // que devolve a música sozinha quando remove 1 e um array quando remove várias)
  const track = player.queue.tracks[de];
  // 1ª chamada: tira a música da posição antiga
  await player.queue.splice(de, 1);
  // 2ª chamada: insere na posição nova, sem remover nada (amount = 0)
  await player.queue.splice(para, 0, track);

  return resumirMusica(track);
}
