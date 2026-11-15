// Os eventos do player (do Lavalink) que NÃO dependem do Discord: o que acontece quando uma
// música começa, termina ou a fila acaba. Aqui se encontram a fila justa, o histórico e a
// rádio. O que é do Discord (mensagens no chat, sair da call) fica no index.js, que recebe
// os avisos pelas funções passadas ao ligarEventos.
// Separado do index.js pra dar pra testar com um Lavalink de verdade sem ligar o bot.
import { anotarVez, reorganizar } from './fila-justa.js';
import { registrarFim, registrarInicio } from './historico.js';
import { lerModos, mudarModo } from './preferencias.js';
import { tocarRadio } from './radio.js';

// por que a música parou (o "reason" do Lavalink) -> o "fim" do histórico
const FIM_DO_MOTIVO = {
  finished: 'completa',
  stopped: 'pulada', // pular, ou parar a fila
  replaced: 'pulada', // outra música entrou no lugar
  loadFailed: 'erro',
  cleanup: 'erro',
};

// Fecha a entrada do histórico da música que estava tocando.
// O tempo ouvido é contado no relógio (não pela posição da música): pausas não contam, e
// adiantar a música pela barra não "ouve" o trecho pulado. Fica no player, em 'ouvindo':
// { uid, desde (quando voltou a tocar, ou null se pausada), acumulado (ms já tocados) }.
function fecharEntrada(player, fim) {
  const ouvindo = player.getData('ouvindo');
  if (!ouvindo) return;
  player.setData('ouvindo', undefined);
  const ouviu = ouvindo.acumulado + (ouvindo.desde ? Date.now() - ouvindo.desde : 0);
  registrarFim(player.guildId, ouvindo.uid, { fim, ouviu });
}

// Liga os eventos num LavalinkManager.
//   notificar(guildId)       -> manda o estado novo pro painel
//   avisar(guildId, texto)   -> manda um aviso pro painel
//   ouvintes(guildId)        -> ids de quem está na call do bot (sem bots)
//   aoFicarSemMusica(player) -> a fila acabou de verdade (o index.js agenda a saída da call)
export function ligarEventos(lavalink, { notificar, avisar, ouvintes, aoFicarSemMusica }) {
  lavalink.on('trackStart', async (player, track) => {
    if (track) {
      // chegou a vez de quem pediu esta música: ele vai pro fim da ordem da fila justa
      anotarVez(player, track);
      // cada vez que o bot entra numa call é uma sessão nova do histórico ("esta call")
      if (!player.getData('sessao')) player.setData('sessao', String(Date.now()));
      registrarInicio(player.guildId, track, player.getData('sessao'));
      player.setData('ouvindo', { uid: track.userData?.uid ?? null, desde: Date.now(), acumulado: 0 });
    }
    // Com o "repetir a fila", a lib devolve a música que acabou pro FIM da fila, por fora do
    // musica.js: no modo justo ela precisa voltar pro lugar de quem pediu.
    if (lerModos(player.guildId).filaJusta) await reorganizar(player).catch(console.error);

    // aqui a música nova já é a queue.current: momento certo de atualizar o painel
    // (sem "Tocando agora" no chat: quem está no painel já vê)
    notificar(player.guildId);
  });

  // o relógio do "tempo ouvido" para na pausa e volta no continuar
  lavalink.on('playerPaused', (player) => {
    const ouvindo = player.getData('ouvindo');
    if (!ouvindo?.desde) return;
    player.setData('ouvindo', { ...ouvindo, acumulado: ouvindo.acumulado + Date.now() - ouvindo.desde, desde: null });
  });
  lavalink.on('playerResumed', (player) => {
    const ouvindo = player.getData('ouvindo');
    if (ouvindo && !ouvindo.desde) player.setData('ouvindo', { ...ouvindo, desde: Date.now() });
  });

  // Sem notificar aqui: o trackEnd roda antes da próxima música virar a queue.current, então
  // o painel receberia um estado "pela metade". Quem avisa é o trackStart ou o queueEnd.
  // (Atenção: na ÚLTIMA música da fila a lib não emite trackEnd, só o queueEnd.)
  lavalink.on('trackEnd', (player, track, payload) => {
    console.log(`Música terminou: ${track?.info?.title} (motivo: ${payload.reason})`);
    fecharEntrada(player, FIM_DO_MOTIVO[payload.reason] ?? 'erro');
  });

  // a música não conseguiu tocar (ex.: o YouTube recusou o vídeo): vai pro painel, não pro chat
  lavalink.on('trackError', (player, track, payload) => {
    console.error('Erro ao tocar:', track?.info?.title, payload.exception);
    // (a lib segue sozinha pra próxima, se houver; o painel vê pela fila)
    avisar(player.guildId, `Não consegui tocar "${track?.info?.title ?? 'a música'}"`);
  });

  lavalink.on('trackStuck', (player, track, payload) => {
    console.error('Música travou:', track?.info?.title, payload);
  });

  lavalink.on('queueEnd', async (player, track, payload) => {
    console.log(`A fila acabou em: ${track?.info?.title} (motivo: ${payload?.reason ?? payload?.type})`);
    fecharEntrada(player, FIM_DO_MOTIVO[payload?.reason] ?? 'erro');
    // a última música que tocou: é dela que a rádio parte (agora, ou se ligarem a rádio depois)
    if (track) player.setData('ultima', track);

    // Modo rádio: se escolher uma música, a fila não acabou (o trackStart dela avisa o painel).
    if (await tocarRadio(player, track, ouvintes(player.guildId))) return;

    // a lib já zerou a queue.current: o painel mostra a fila vazia
    notificar(player.guildId);
    aoFicarSemMusica(player);
  });

  // o bot saiu da call no meio de uma música (/sair, desligar): fecha a entrada dela
  lavalink.on('playerDestroy', (player) => {
    fecharEntrada(player, 'interrompida');
  });
}

// Liga ou desliga um modo da call (ver preferencias.js) e faz o que precisa acontecer NA
// HORA no player que estiver tocando. Devolve os modos do servidor depois da mudança.
// É por aqui que o painel e o /modo mudam os modos (não direto pelo mudarModo).
export async function aplicarModo(lavalink, guildId, modo, ligado, ouvintes) {
  const modos = mudarModo(guildId, modo, ligado);
  const player = lavalink.getPlayer(guildId);
  if (!player) return modos;

  // ligou a fila justa: a fila que já existe passa a revezar
  if (modo === 'filaJusta' && ligado) await reorganizar(player);
  // desligou a votação: os votos em andamento não valem mais nada
  if (modo === 'votacao' && !ligado) player.setData('votacao', undefined);
  // ligou a rádio com o bot parado na call: começa já, a partir da última que tocou
  if (modo === 'radio' && ligado && !player.queue.current) {
    await tocarRadio(player, player.getData('ultima'), ouvintes);
  }
  return modos;
}
