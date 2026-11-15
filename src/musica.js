// Camada de lógica da música: fila e player.
// Não sabe nada de Discord (nada de interaction.reply aqui): devolve dados ou lança erro,
// e quem chamou (slash command ou, depois, o site) decide como responder.
import { randomUUID } from 'node:crypto';
import { cederVaga, donoDe, reorganizar } from './fila-justa.js';
import { lerModos } from './preferencias.js';

// o modo "fila justa" deste servidor está ligado? (as músicas se revezam entre quem pediu)
const filaJusta = (player) => lerModos(player.guildId).filaJusta;

// Quem "pede" as músicas do modo rádio (ver radio.js). Fica aqui porque o resumirMusica
// precisa reconhecer essas músicas, e o radio.js importa deste arquivo (não o contrário).
export const QUEM_RADIO = { id: 'radio', username: 'Rádio XIXICA' };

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
    pedidoPorId: track.requester?.id ?? null, // pra saber de quem é cada música (fila justa, votação)
    daRadio: track.requester?.id === QUEM_RADIO.id, // escolhida pelo modo rádio, não por alguém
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
export function conferirUid(track, uidEsperado) {
  if (uidEsperado !== undefined && track.userData?.uid !== uidEsperado) {
    throw new ErroMusica('A fila mudou, tente de novo');
  }
}

// Link do Spotify: open.spotify.com/... (inclusive /intl-pt/...) ou spotify:playlist:...
// Só funciona quando quem hospeda ligou o Spotify no Lavalink (plugin LavaSrc, opcional:
// ver "Playlists do Spotify" no README). O Spotify só entrega a lista; o áudio vem do YouTube.
const LINK_SPOTIFY = /^(https?:\/\/)?open\.spotify\.com\/|^spotify:/i;

// o Lavalink deste player está com o Spotify ligado? (o LavaSrc registra a fonte "spotify")
function spotifyLigado(player) {
  return Boolean(player.node?.info?.sourceManagers?.includes('spotify'));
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
  const doSpotify = LINK_SPOTIFY.test(texto);
  // Sem o Spotify ligado, a lib recusaria o link com um erro técnico. A mensagem é pra quem
  // está na call (não pra quem hospeda), então diz o que dá pra fazer agora.
  if (doSpotify && !spotifyLigado(player)) {
    throw new ErroMusica('Este XIXICA não está com o Spotify ligado. Busque pelo nome ou cole um link do YouTube');
  }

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
    if (doSpotify) {
      // Playlist feita pelo próprio Spotify (Top Brasil, Daily Mix...): o erro diz isso com
      // todas as letras, e o Spotify não deixa apps de terceiros lerem essas.
      if (motivos.some((linha) => /generated playlists/i.test(linha))) {
        throw new ErroMusica('Playlists feitas pelo próprio Spotify (como Top Brasil e Daily Mix) não funcionam. As criadas por pessoas, sim');
      }
      // O resto vem genérico ("Server responded with an error"): pode ser a playlist privada ou
      // as chaves. Pra quem está na call, o que ela pode conferir; pra quem hospeda, a dica aqui.
      console.error('  Se TODO link do Spotify falha: confira o clientId e o clientSecret no lavalink/application.yml');
      console.error('  e se o dono do app do Spotify tem Premium (exigência do Spotify desde 2026).');
      throw new ErroMusica('O Spotify recusou esse link. Se for uma playlist, confira se ela é pública');
    }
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
  const justa = filaJusta(player);
  // Fila cheia. No modo justo, quem tem mais músicas cede a última pra quem tem menos
  // (ver cederVaga); fora dele, ou se quem pede já é quem mais tem, não cabe mesmo.
  let cedeu = null;
  if (player.queue.tracks.length >= MAX_FILA) {
    if (justa) cedeu = await cederVaga(player, donoDe(track));
    if (!cedeu) throw new ErroMusica(`A fila está cheia (máximo de ${MAX_FILA} músicas)`);
  }
  const entrada = criarEntrada(track);
  await player.queue.add(entrada);
  // no modo justo a música não fica no fim: vai pro próximo lugar que é de quem pediu
  if (justa) await reorganizar(player);
  await tocarSeParado(player);
  return {
    ...resumirMusica(entrada),
    // onde ela ficou na fila (começa em 1); 0 = não ficou na fila, já começou a tocar
    posicao: player.queue.tracks.indexOf(entrada) + 1,
    // a música que saiu pra dar a vaga (resumo), ou null
    cedeu: cedeu && resumirMusica(cedeu),
  };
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
  // no modo justo, a playlist entra revezando com as músicas dos outros
  if (filaJusta(player)) await reorganizar(player);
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

// Pausa a música atual. Pausar o que já está pausado não é erro: dois amigos clicando
// juntos querem a mesma coisa.
// uidEsperado (opcional): uid da música atual que quem pediu está vendo.
export async function pausar(player, uidEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  conferirUid(atual, uidEsperado);
  if (player.paused) return resumirMusica(atual);

  // A lib congela a posição no último aviso do Lavalink (vem a cada 5s), que pode estar
  // até 5s atrás: a barra do painel "voltaria" ao pausar. Guarda a posição calculada antes.
  const posicao = player.position;
  await player.pause();
  player.lastPosition = posicao;
  return resumirMusica(atual);
}

// Volta a tocar a música pausada (continuar o que já está tocando também não é erro).
export async function continuar(player, uidEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  conferirUid(atual, uidEsperado);
  if (player.paused) await player.resume();
  return resumirMusica(atual);
}

// Vai para um ponto da música atual (posicao em milissegundos, a partir do começo).
export async function posicionar(player, posicao, uidEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  conferirUid(atual, uidEsperado);
  if (atual.info.isStream || !atual.info.isSeekable) {
    throw new ErroMusica('Essa música não dá pra adiantar');
  }
  if (!Number.isFinite(posicao)) throw new ErroMusica('Posição inválida');
  // 1s antes do fim, no máximo: posicionar no fim exato faz o Lavalink recusar
  const limite = Math.max(0, atual.info.duration - 1000);
  await player.seek(Math.min(Math.max(0, Math.round(posicao)), limite));
}

// Embaralha as próximas (a atual continua tocando). Devolve quantas foram embaralhadas.
export async function embaralhar(player) {
  if (player.queue.tracks.length < 2) {
    throw new ErroMusica('Precisa de pelo menos 2 músicas na fila pra embaralhar');
  }
  await player.queue.shuffle();
  // no modo justo, o embaralhar sorteia a ordem das músicas de cada pessoa; o revezamento fica
  if (filaJusta(player)) await reorganizar(player);
  return player.queue.tracks.length;
}

// Modos de repetir (os nomes são os da lib):
//   'off'   -> não repete: a fila acaba e o bot sai da call depois de um tempo;
//   'queue' -> repete a fila: cada música que termina volta pro fim da fila;
//   'track' -> repete a música atual sem parar (o Pular ainda passa pra próxima).
export const MODOS_REPETIR = ['off', 'queue', 'track'];

export async function repetir(player, modo) {
  if (!MODOS_REPETIR.includes(modo)) throw new ErroMusica('Modo de repetir inválido');
  await player.setRepeatMode(modo);
}

// Devolve o estado do player com dados simples:
//   atual    -> a música tocando (null se nada estiver tocando)
//   proximas -> a fila
//   pausado  -> se a música atual está pausada
//   posicao  -> onde a música atual está, em ms (o painel faz a barra andar sozinho a partir daqui)
//   repetir  -> 'off', 'queue' ou 'track' (ver MODOS_REPETIR)
export function listarFila(player) {
  const atual = player.queue.current;
  return {
    atual: atual ? resumirMusica(atual) : null,
    proximas: player.queue.tracks.map(resumirMusica),
    pausado: Boolean(atual && player.paused),
    // pausado: a posição fica parada no lastPosition (o player.position da lib continuaria
    // contando o tempo desde o último aviso do Lavalink, mesmo com a música parada)
    posicao: atual ? Math.round(player.paused ? player.lastPosition : player.position) : 0,
    repetir: player.repeatMode,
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

  // No modo justo, mover muda a ordem das músicas de quem pediu, mas o revezamento se mantém:
  // a música vai pro lugar DA PESSOA mais perto de onde foi solta. ajustada = ela não ficou
  // exatamente onde pediram (o painel explica isso pra quem arrastou).
  if (filaJusta(player)) await reorganizar(player);
  return { ...resumirMusica(track), ajustada: player.queue.tracks.indexOf(track) !== para };
}
