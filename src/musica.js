// Camada de lógica da música: fila e player.
// Não sabe nada de Discord (nada de interaction.reply aqui): devolve dados ou lança erro,
// e quem chamou (slash command ou, depois, o site) decide como responder.

// Erro "esperado", com mensagem pronta pra mostrar ao usuário (ex.: "a fila está vazia").
// Erros de outro tipo são bugs ou falhas inesperadas.
export class ErroMusica extends Error {}

// converte uma track da lib em dados simples (o que o Discord e o site precisam mostrar)
function resumirMusica(track) {
  return {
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

// Pula a música atual. Devolve os dados da música que foi pulada.
export async function pular(player) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');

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
export async function remover(player, posicao) {
  validarPosicao(player, posicao);
  const track = player.queue.tracks[posicao];
  await player.queue.remove(posicao);
  return resumirMusica(track);
}

// Move uma música de uma posição para outra (as duas começam em 0).
// Devolve os dados da música movida.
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
