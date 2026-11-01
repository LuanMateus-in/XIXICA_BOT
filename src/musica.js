// Camada de lógica da música: fila e player.
// Não sabe nada de Discord (nada de interaction.reply aqui): devolve dados ou lança erro,
// e quem chamou (slash command ou, depois, o site) decide como responder.
import { randomUUID } from 'node:crypto';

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

// quantos resultados uma busca por texto devolve
const MAX_RESULTADOS = 10;
// Quantas músicas uma playlist pode colocar de uma vez. Uma playlist pode ter centenas de
// faixas: isso entupiria a fila e cada atualização do painel mandaria a lista inteira.
export const MAX_POR_PLAYLIST = 100;
// Tamanho máximo da fila (sem contar a que está tocando). Mesmo com o limite por playlist,
// várias importações seguidas fariam a fila crescer sem fim.
export const MAX_FILA = 300;

// converte uma track da lib em dados simples (o que o Discord e o site precisam mostrar)
export function resumirMusica(track) {
  return {
    // id × uid: o id diz QUAL música é (o mesmo vídeo duas vezes tem o mesmo id);
    // o uid diz qual ENTRADA da fila é (cada vez que algo entra na fila ganha um uid novo).
    // Resultados de busca ainda não entraram na fila, então não têm uid (null).
    id: track.info.identifier,    // id curto da música (no YouTube, o id do vídeo)
    uid: track.userData?.uid ?? null,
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

// Evita mexer na coisa errada quando a tela de quem pediu está desatualizada:
// quem pede manda o que está VENDO; se não bater com o servidor, recusa.
// esperado undefined = não conferir (ex.: comandos do Discord não mandam nada).

// Para os resultados da busca: confere QUAL música é (id).
export function conferirId(track, idEsperado, mensagem = 'Os resultados mudaram, busque de novo') {
  if (idEsperado !== undefined && track.info.identifier !== idEsperado) {
    throw new ErroMusica(mensagem);
  }
}

// Para a fila (remover, pular, mover): confere qual ENTRADA é (uid). Com o uid, a mesma
// música duas vezes na fila são entradas diferentes, então uma tela desatualizada nunca
// mexe na cópia errada.
function conferirUid(track, uidEsperado) {
  if (uidEsperado !== undefined && track.userData?.uid !== uidEsperado) {
    throw new ErroMusica('A fila mudou, tente de novo');
  }
}

// Busca no YouTube (texto ou link). O Lavalink diz o que encontrou, e o retorno diz o tipo:
//   { tipo: 'busca', tracks }       -> texto ou link de um vídeo: até MAX_RESULTADOS tracks
//   { tipo: 'playlist', nome, capa, tracks, selecionada }
//                                   -> link de playlist: todas as faixas (o limite é aplicado
//                                      ao adicionar). selecionada: a faixa do link, quando ele
//                                      é um vídeo dentro de playlist (watch?v=X&list=Y); senão null
// Sempre tracks da lib (não os resumos): quem chama decide o que fazer com elas.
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

  if (resultado.loadType === 'playlist') {
    return {
      tipo: 'playlist',
      nome: resultado.playlist?.name ?? 'Playlist sem nome',
      capa: resultado.playlist?.thumbnail ?? resultado.tracks[0].info.artworkUrl ?? null,
      tracks: resultado.tracks,
      selecionada: resultado.playlist?.selectedTrack ?? null,
    };
  }
  return { tipo: 'busca', tracks: resultado.tracks.slice(0, MAX_RESULTADOS) };
}

// Transforma uma track numa ENTRADA da fila: uma cópia com uid novo.
// Cópia, e não o objeto original: os resultados da busca ficam guardados no socket e
// a mesma track pode ser adicionada duas vezes. Escrevendo o uid direto nela, as duas
// entradas seriam o MESMO objeto, e o segundo uid sobrescreveria o primeiro.
// (Cópia rasa basta: o info é só lido, e a lib reconhece a cópia como track.)
function criarEntrada(track) {
  return { ...track, userData: { ...track.userData, uid: randomUUID() } };
}

// Depois de colocar algo na fila: se nada estiver tocando, começa.
// Por que queue.current e não player.playing: o play() preenche queue.current na hora,
// mas playing só vira true quando o trackStart chega. Se dois pedidos chegarem nesse
// intervalo, os dois veriam !playing e chamariam play() duas vezes. Com queue.current
// o segundo já vê a música do primeiro e só deixa a sua na fila.
async function tocarSeParado(player) {
  if (!player.queue.current) {
    await player.play();
  }
}

// AS portas de entrada da fila (Discord e painel): adicionar (uma) e adicionarVarias
// (playlist). Nada de player.queue.add direto em outro lugar: a entrada ficaria sem uid,
// as keys do React colidiriam e o arraste quebraria.

// Coloca uma música no fim da fila e, se nada estiver tocando, começa a tocar.
// Devolve o resumo da entrada adicionada.
export async function adicionar(player, track) {
  if (player.queue.tracks.length >= MAX_FILA) {
    throw new ErroMusica(`A fila está cheia (máximo de ${MAX_FILA} músicas)`);
  }
  const entrada = criarEntrada(track);
  await player.queue.add(entrada);
  await tocarSeParado(player);
  return resumirMusica(entrada);
}

// Coloca várias músicas (uma playlist) no fim da fila, de uma vez só.
// Respeita MAX_POR_PLAYLIST e o espaço que sobra até MAX_FILA.
// Devolve { adicionadas, total }: total é quantas a playlist tinha, pra avisar quando cortar.
export async function adicionarVarias(player, tracks) {
  const espaco = MAX_FILA - player.queue.tracks.length;
  if (espaco <= 0) throw new ErroMusica(`A fila está cheia (máximo de ${MAX_FILA} músicas)`);

  const entradas = tracks.slice(0, Math.min(MAX_POR_PLAYLIST, espaco)).map(criarEntrada);
  // um queue.add com o array todo (a lib aceita): a fila muda uma vez só
  await player.queue.add(entradas);
  await tocarSeParado(player);
  return { adicionadas: entradas.length, total: tracks.length };
}

// Pula a música atual. Devolve os dados da música que foi pulada.
// uidEsperado (opcional): uid da música atual que quem pediu está vendo.
export async function pular(player, uidEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  // ex.: dois amigos clicam em "Pular" juntos: sem isso, pulariam duas músicas
  conferirUid(atual, uidEsperado);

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
// uidEsperado (opcional): uid da entrada que quem pediu vê nessa posição.
export async function remover(player, posicao, uidEsperado) {
  // ordem: validar (a posição existe?) -> conferir (é a entrada certa?) -> remover
  validarPosicao(player, posicao);
  const track = player.queue.tracks[posicao];
  conferirUid(track, uidEsperado);
  await player.queue.remove(posicao);
  return resumirMusica(track);
}

// Move uma música de uma posição para outra (as duas começam em 0), como o arrayMove do
// painel: tira de "de" e põe em "para". Devolve os dados da música movida.
// uidEsperado (opcional): uid da entrada ARRASTADA (a que está em "de" na tela de quem pediu).
export async function mover(player, de, para, uidEsperado) {
  validarPosicao(player, de);
  validarPosicao(player, para);

  // pega a música antes de mexer na fila (não depende do retorno do splice da lib,
  // que devolve a música sozinha quando remove 1 e um array quando remove várias)
  const track = player.queue.tracks[de];
  // mesma corrida do remover: se a fila mudou, "de" pode apontar pra outra entrada
  conferirUid(track, uidEsperado);

  // 1ª chamada: tira a música da posição antiga
  await player.queue.splice(de, 1);
  // 2ª chamada: insere na posição nova, sem remover nada (amount = 0)
  await player.queue.splice(para, 0, track);

  return resumirMusica(track);
}
