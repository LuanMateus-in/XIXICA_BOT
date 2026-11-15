// Votação pra pular: com mais de 2 pessoas ouvindo, uma pessoa sozinha não pula a música de
// todo mundo: precisa da maioria.
//
// As regras:
// - "Ouvintes" são as pessoas (sem contar bots) no canal de voz do bot. Quem chama passa a
//   lista de ids: este arquivo não sabe nada de Discord.
// - Pula direto, sem votação: com 1 ou 2 ouvintes; quem pediu a música (pode desistir do
//   próprio pedido); músicas do modo rádio (ninguém pediu); e com o modo "votacao" desligado.
// - Senão, cada pedido de pular vira um voto. Pula quando os votos de quem AINDA está na call
//   passam da metade dos ouvintes (3 pessoas: 2 votos; 4: 3; 5: 3).
// - A votação é da música que está tocando: trocou a música, os votos somem (são guardados
//   com o uid dela).
// - Gente entrando e saindo muda a conta: quem sai leva o voto junto, e a maioria é recalculada
//   (ver revisarVotacao, que o index.js chama quando alguém entra ou sai do canal).
import { ErroMusica, QUEM_RADIO, conferirUid, pular, resumirMusica } from './musica.js';
import { donoDe } from './fila-justa.js';
import { lerModos } from './preferencias.js';

// quantos votos são "a maioria" de n ouvintes: mais da metade
export function maioria(n) {
  return Math.floor(n / 2) + 1;
}

// Por quanto tempo um pulo "a caminho" segura os próximos pedidos (ver pularAgora). Curto de
// propósito: se o Lavalink não pular por algum motivo, a música não fica impossível de pular.
const TEMPO_DO_PULO = 5000;

// a votação da música atual, ou null (os votos de uma música antiga não valem pra nova)
function votacaoDa(player, atual) {
  const votacao = player.getData('votacao');
  return votacao && votacao.uid === atual?.userData?.uid ? votacao : null;
}

// os votos que contam: só de quem continua na call
const votosValidos = (votacao, ouvintes) => [...votacao.votos].filter((id) => ouvintes.includes(id));

// Pula de verdade. Marca que o pulo DESTA música está a caminho: entre o pedido e a música
// trocar passam alguns milissegundos, e um segundo pedido nesse intervalo (dois votos chegando
// juntos, alguém saindo da call bem na hora) pularia a música seguinte também.
async function pularAgora(player, atual) {
  const uid = atual.userData?.uid;
  player.setData('pulando', { uid, ate: Date.now() + TEMPO_DO_PULO });
  player.setData('votacao', undefined);
  try {
    return await pular(player, uid);
  } catch (erro) {
    player.setData('pulando', undefined); // não pulou: libera pra tentar de novo
    throw erro;
  }
}

function pulandoEsta(player, atual) {
  const pulando = player.getData('pulando');
  return Boolean(pulando && pulando.uid === atual.userData?.uid && Date.now() < pulando.ate);
}

// Alguém pediu pra pular (painel, /pular ou o botão de votar no Discord).
//   quem: id de quem pediu · ouvintes: ids de quem está na call · uidEsperado (opcional): a
//   música que a pessoa está vendo (mesma proteção do pular do musica.js)
// Devolve { pulou: true, musica } ou { pulou: false, musica, votos, necessarios, jaTinhaVotado }.
export async function pedirPulo(player, quem, ouvintes, uidEsperado) {
  const atual = player.queue.current;
  if (!atual) throw new ErroMusica('Não tem nada tocando');
  conferirUid(atual, uidEsperado);
  const musica = resumirMusica(atual);

  // já está pulando esta música: o pedido chegou atrasado, não é pra pular a próxima
  if (pulandoEsta(player, atual)) return { pulou: true, musica };

  if (!lerModos(player.guildId).votacao) return { pulou: true, musica: await pularAgora(player, atual) };

  // com a votação ligada, só quem está ouvindo decide
  if (!ouvintes.includes(quem)) throw new ErroMusica('Entre na call pra pular a música');

  const dono = donoDe(atual);
  const direto = ouvintes.length <= 2 || dono === quem || dono === QUEM_RADIO.id;
  if (direto) return { pulou: true, musica: await pularAgora(player, atual) };

  const votacao = votacaoDa(player, atual) ?? { uid: atual.userData?.uid, votos: new Set() };
  const jaTinhaVotado = votacao.votos.has(quem);
  votacao.votos.add(quem);
  player.setData('votacao', votacao);

  const votos = votosValidos(votacao, ouvintes).length;
  const necessarios = maioria(ouvintes.length);
  if (votos >= necessarios) return { pulou: true, musica: await pularAgora(player, atual) };
  return { pulou: false, musica, votos, necessarios, jaTinhaVotado };
}

// Alguém entrou ou saiu da call: a conta mudou. Se com as pessoas que sobraram os votos já
// bastam, pula. Devolve a música pulada, ou null se nada aconteceu.
export async function revisarVotacao(player, ouvintes) {
  const atual = player.queue.current;
  const votacao = votacaoDa(player, atual);
  if (!atual || !votacao || pulandoEsta(player, atual)) return null;

  const votos = votosValidos(votacao, ouvintes).length;
  // sem ninguém na call não tem quem decida; com 1 ou 2 pessoas, um voto de quem ficou basta
  // (é a regra do "pula direto")
  const necessarios = ouvintes.length <= 2 ? 1 : maioria(ouvintes.length);
  if (ouvintes.length === 0 || votos < necessarios) return null;
  return pularAgora(player, atual);
}

// Pro painel: como está a votação da música atual.
// null = ninguém votou; senão { votos: [ids de quem votou e está na call], necessarios }.
export function estadoDaVotacao(player, ouvintes) {
  const votacao = votacaoDa(player, player.queue.current);
  if (!votacao) return null;
  const votos = votosValidos(votacao, ouvintes);
  return votos.length ? { votos, necessarios: maioria(ouvintes.length) } : null;
}
