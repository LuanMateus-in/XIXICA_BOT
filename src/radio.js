// Modo rádio: quando a fila acaba, em vez de ficar em silêncio (e sair da call depois de um
// tempo), o bot continua com músicas parecidas com a última que tocou.
//
// De onde vêm as músicas: do "Mix" do YouTube, a playlist automática que o YouTube monta a
// partir de um vídeo (o link é watch?v=ID&list=RD + ID). O Lavalink carrega ela como uma
// playlist comum, com umas 25 músicas.
//
// As regras:
// - Só toca com o modo "radio" ligado E com gente ouvindo: sem ninguém na call, a fila acaba
//   de verdade (e o bot sai depois do tempo de sempre). É isso que impede a rádio de tocar
//   pra ninguém a noite inteira.
// - Uma música por vez: a rádio só escolhe a próxima quando a fila acaba de novo. Assim, o
//   pedido de qualquer pessoa entra na frente (a fila está vazia) e a rádio espera a vez.
// - Não repete: pula o que tocou nas últimas músicas (pelo histórico) e a própria semente.
// - Pula lives e vídeos muito longos (um "mix de 1 hora" travaria a rádio numa faixa só).
// - As músicas do mix ficam guardadas no player ("candidatas"): enquanto a rádio segue na
//   mesma estação, não pergunta nada ao YouTube. Só carrega um mix novo quando as candidatas
//   acabam ou quando alguém pediu uma música no meio (a estação muda pra seguir o pedido).
import { QUEM_RADIO, adicionar } from './musica.js';
import { idsRecentes } from './historico.js';
import { lerModos } from './preferencias.js';

const DURACAO_MAXIMA = 12 * 60 * 1000; // 12 minutos
// quantas músicas pra trás a rádio olha pra não repetir
const MEMORIA = 60;

// Carrega o mix do YouTube de uma música. Devolve as tracks (ou [] se não der).
async function carregarMix(player, semente) {
  let id = semente.info.identifier;
  // A música não é do YouTube (ex.: SoundCloud): acha a versão do YouTube pelo nome e parte dela.
  if (semente.info.sourceName !== 'youtube') {
    const busca = await player.search(
      { query: `${semente.info.title} ${semente.info.author}`, source: 'ytsearch' },
      QUEM_RADIO,
    );
    id = busca.tracks?.[0]?.info.identifier;
    if (!id) return [];
  }
  const mix = await player.search({ query: `https://www.youtube.com/watch?v=${id}&list=RD${id}` }, QUEM_RADIO);
  return mix.loadType === 'playlist' ? mix.tracks : [];
}

// A fila acabou: toca a próxima da rádio, se for o caso.
//   semente:  a música que acabou de tocar (a rádio parte dela)
//   ouvintes: ids de quem está na call (quem chama passa; este arquivo não sabe de Discord)
// Devolve o resumo da música escolhida, ou null se a rádio não tocou nada (desligada, sem
// ninguém ouvindo, sem música parecida, ou o YouTube falhou).
export async function tocarRadio(player, semente, ouvintes) {
  if (!lerModos(player.guildId).radio || !semente || ouvintes.length === 0) return null;

  const jaTocaram = idsRecentes(player.guildId, MEMORIA);
  jaTocaram.add(semente.info.identifier);
  const serve = (track) =>
    !jaTocaram.has(track.info.identifier) && !track.info.isStream && track.info.duration <= DURACAO_MAXIMA;

  try {
    // continua na mesma estação só se a última música também era da rádio
    const mesmaEstacao = semente.requester?.id === QUEM_RADIO.id;
    let candidatas = (mesmaEstacao ? player.getData('radio') ?? [] : []).filter(serve);
    if (candidatas.length === 0) candidatas = (await carregarMix(player, semente)).filter(serve);
    if (candidatas.length === 0) return null;

    const [escolhida, ...resto] = candidatas;
    player.setData('radio', resto);
    return await adicionar(player, escolhida);
  } catch (erro) {
    // a rádio é um extra: se falhar, a fila só acaba como sempre acabou
    console.error('A rádio não conseguiu escolher a próxima música:', erro);
    return null;
  }
}
