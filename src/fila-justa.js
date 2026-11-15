// Fila justa: as músicas se revezam entre quem pediu (A, B, C, A, B, C...), em vez de tocar
// na ordem de chegada. Sem isso, quem importa uma playlist de 100 músicas faz todo mundo
// esperar 100 músicas.
//
// As regras:
// - Cada pessoa tem a sua "pilha" de pedidos, na ordem em que ela pediu. A fila é montada
//   pegando uma música de cada pessoa por rodada.
// - A ordem da vez: primeiro quem ainda não tocou nada nesta call, depois quem tocou há mais
//   tempo. Quem está com a música tocando agora acabou de ter a vez: fica por último.
// - Arrastar e embaralhar continuam valendo, mas só mudam a ordem das músicas DE CADA PESSOA:
//   depois de qualquer mudança a fila é reintercalada (ver reorganizar). Arrastar a 3ª música
//   da Ana pro topo faz dela a próxima da Ana, no lugar que é da Ana.
// - Com uma pessoa só pedindo, nada muda: a fila é a pilha dela.
//
// Liga e desliga pelo modo "filaJusta" (preferencias.js). Quem chama é o musica.js.

// De quem é o pedido. Músicas sem dono conhecido contam todas como uma "pessoa" só.
export function donoDe(track) {
  return track?.requester?.id ?? 'desconhecido';
}

// Anota que chegou a vez de alguém: chamar quando uma música COMEÇA a tocar (trackStart).
// Fica guardado no próprio player (some junto com ele quando o bot sai da call):
// uma lista de ids, de quem tocou há mais tempo até quem tocou por último, sem repetir.
export function anotarVez(player, track) {
  const dono = donoDe(track);
  const vez = (player.getData('vez') ?? []).filter((id) => id !== dono);
  vez.push(dono);
  player.setData('vez', vez);
}

// Quem já teve a vez, do mais antigo ao mais recente. Garante que o dono da música atual é
// o último, mesmo que o anotarVez dela ainda não tenha rodado.
function vezDe(player) {
  const vez = player.getData('vez') ?? [];
  const atual = player.queue.current;
  if (!atual) return vez;
  return [...vez.filter((id) => id !== donoDe(atual)), donoDe(atual)];
}

// A conta em si, sem player: recebe as próximas e quem já teve a vez, devolve as próximas
// intercaladas (um array novo; a ordem das músicas de cada pessoa não muda).
export function intercalar(tracks, vez = []) {
  // a pilha de cada pessoa, na ordem em que as músicas dela estão na fila
  const pilhas = new Map();
  for (const track of tracks) {
    const dono = donoDe(track);
    if (!pilhas.has(dono)) pilhas.set(dono, []);
    pilhas.get(dono).push(track);
  }

  // A ordem da vez. Quem nunca tocou (-1) vem antes de todo mundo; entre eles, e entre
  // empates, vale quem aparece primeiro na fila (o sort do JavaScript mantém essa ordem).
  const pessoas = [...pilhas.keys()].sort((a, b) => vez.indexOf(a) - vez.indexOf(b));

  const intercaladas = [];
  while (intercaladas.length < tracks.length) {
    for (const pessoa of pessoas) {
      const proxima = pilhas.get(pessoa).shift();
      if (proxima) intercaladas.push(proxima);
    }
  }
  return intercaladas;
}

// Reintercala a fila do player. Chamar depois de qualquer coisa que mexa na fila com o modo
// ligado. Devolve true se a ordem mudou.
export async function reorganizar(player) {
  const antes = player.queue.tracks;
  const depois = intercalar(antes, vezDe(player));
  if (depois.every((track, i) => track === antes[i])) return false;
  // troca a fila inteira de uma vez (uma chamada só da lib)
  await player.queue.splice(0, antes.length, depois);
  return true;
}

// Fila cheia no modo justo: quem tem MAIS músicas na fila cede a última pra quem tem menos.
// Sem isso, três playlists de uma pessoa lotam a fila e ninguém mais consegue pedir nada.
// Só cede se quem está pedindo tem menos músicas que o dono da maior pilha (com pilhas
// iguais, a fila está cheia pra todo mundo). Devolve a música que saiu, ou null se não cedeu.
export async function cederVaga(player, paraQuem) {
  const quantas = new Map();
  for (const track of player.queue.tracks) quantas.set(donoDe(track), (quantas.get(donoDe(track)) ?? 0) + 1);

  const [maior, total] = [...quantas.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (maior === undefined || (quantas.get(paraQuem) ?? 0) >= total) return null;

  const posicao = player.queue.tracks.findLastIndex((track) => donoDe(track) === maior);
  const saiu = player.queue.tracks[posicao];
  await player.queue.splice(posicao, 1);
  return saiu;
}
