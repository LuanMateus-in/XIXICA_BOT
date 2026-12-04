import { Client, Events, GatewayIntentBits } from 'discord.js';
import { LavalinkManager } from 'lavalink-client';
import { DEFINICOES, anotarComandos, comandosMudaram, criarComandos } from './comandos.js';
import { ligarEventos } from './eventos.js';
import { apagarLink, guardarLink, servidoresComLink } from './links-do-painel.js';
import { ErroMusica } from './musica.js';
import { revisarVotacao } from './votacao.js';
import { iniciarServidor } from './web.js';

// quanto tempo o bot espera na call depois que a fila acaba
const TEMPO_PARA_SAIR = 10 * 60 * 1000; // 10 minutos
// quanto tempo o bot fica na call depois que todo mundo saiu (mesmo com música na fila)
const TEMPO_SOZINHA = 5 * 60 * 1000; // 5 minutos

// endereço do painel (o Express serve ele aqui); vai no "Cheguei em #canal"
const PAINEL_URL = process.env.PAINEL_URL ?? 'http://localhost:3000';

// GuildVoiceStates: necessário para saber em qual canal de voz o usuário está
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  // o bot nunca notifica ninguém: um título de música com "@everyone" ou um <@id> vira só texto
  allowedMentions: { parse: [] },
});

client.lavalink = new LavalinkManager({
  nodes: [
    {
      id: 'principal',
      // Por padrão, o Lavalink roda no mesmo PC (é o que o npm run iniciar liga).
      // LAVALINK_HOST/LAVALINK_PORT no .env: pra usar um Lavalink em outra máquina.
      host: process.env.LAVALINK_HOST ?? '127.0.0.1',
      port: Number(process.env.LAVALINK_PORT ?? 2333),
      authorization: process.env.LAVALINK_PASSWORD,
    },
  ],
  // quando a lib precisa pedir algo ao Discord (ex: "entrar no canal"), usa a conexão do bot
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  // provisório: o nome de verdade do bot é passado no lavalink.init, quando ele fica online
  client: { id: process.env.CLIENT_ID, username: 'XIXICA' },
  autoSkip: true, // quando uma música acaba, toca a próxima da fila sozinho
});

// repassa TODOS os eventos crus do Discord pra lib (é aqui que vão as credenciais de voz)
client.on('raw', (dados) => client.lavalink.sendRawData(dados));

// diz também se o Spotify (opcional, plugin LavaSrc) está ligado: quem hospeda vê na hora
// se a configuração do lavalink/application.yml pegou
client.lavalink.nodeManager.on('connect', (node) => {
  const spotify = node.info?.sourceManagers?.includes('spotify') ? 'ligado' : 'desligado';
  console.log(`Lavalink conectado (${node.id}) · links do Spotify: ${spotify}`);
});
client.lavalink.nodeManager.on('error', (node, erro) => console.error('Erro no Lavalink:', erro));

// ---------- Quem está na call ----------
// Não precisa perguntar nada ao Discord: com o intent GuildVoiceStates o bot mantém em cache
// quem está em qual canal de voz. O painel, a votação e a rádio recebem estas funções prontas,
// sem importar este arquivo (mesmo truque do lavalink).

// Onde a pessoa está ouvindo o bot: { guildId, nome } se ela estiver no canal de voz de algum
// player, ou null. É a "autorização" do painel (o login só diz quem é; isto diz o que pode).
function localizarUsuario(userId) {
  for (const player of client.lavalink.players.values()) {
    const guild = client.guilds.cache.get(player.guildId);
    const estadoDeVoz = guild?.voiceStates.cache.get(userId);
    if (estadoDeVoz?.channelId && estadoDeVoz.channelId === player.voiceChannelId) {
      // o nome usado NESTE servidor (apelido), igual ao do "pedida por" do /tocar
      const nome = estadoDeVoz.member?.displayName ?? null;
      return { guildId: player.guildId, nome };
    }
  }
  return null;
}

// Os ouvintes: ids das pessoas (sem contar bots, nem o próprio bot) no canal de voz do player
// deste servidor. [] se o bot não estiver em call.
function ouvintesDe(guildId) {
  const player = client.lavalink.getPlayer(guildId);
  const guild = client.guilds.cache.get(guildId);
  if (!player || !guild) return [];
  return [...guild.voiceStates.cache.values()]
    .filter(
      (estado) =>
        estado.channelId === player.voiceChannelId && estado.id !== client.user.id && !estado.member?.user.bot,
    )
    .map((estado) => estado.id);
}

// Painel (Express + Socket.IO) no mesmo processo. Dois jeitos de falar com quem está no painel:
// - notificar(guildId): manda o ESTADO (a fila atual). Chamar sempre que a fila mudar E já
//   estiver no estado final (ver o eventos.js).
// - avisar(guildId, mensagem): manda um ACONTECIMENTO, que aparece e some (ex.: "não consegui tocar X").
const { notificar, avisar } = iniciarServidor(client.lavalink, {
  localizarUsuario,
  ouvintes: ouvintesDe,
  fotoDoBot: () => client.user?.displayAvatarURL({ extension: 'png', size: 64 }) ?? null,
});

// ---------- Entrar e sair da call ----------

// Quem fica sabendo de quê:
// - "tocando agora" e "não consegui tocar X": quem está ouvindo, e essas pessoas estão no painel
//   (a fila já mostra a música atual; o erro vai como aviso pelo avisar);
// - "cheguei" e "saí": o servidor inteiro, no chat.

// manda uma mensagem no canal de texto em que o player foi criado
// (devolve a Promise: quase ninguém espera, mas o desligar() precisa esperar a mensagem sair)
function falarNoChat(player, mensagem) {
  return client.channels.cache.get(player.textChannelId)?.send(mensagem).catch(console.error);
}

// Apaga a mensagem "Cheguei" (a que tem o link do painel) deste servidor: fora da call, o link
// só levaria a uma página de erro (ver links-do-painel.js). Nunca lança erro.
const apagarLinkDoPainel = (guildId) => apagarLink(guildId, (canalId) => client.channels.fetch(canalId));

// Todas as saídas da call passam pelo playerDestroy, então a mensagem de saída mora SÓ lá.
// O player.destroy(motivo) aceita um texto nosso como motivo, e ele chega naquele evento:
// cada caminho passa o seu, e lá se escolhe a frase.
const SAIDA = {
  INATIVIDADE: 'Xixica:Inatividade',         // a fila acabou e ninguém pôs nada em 10 minutos
  SOZINHA: 'Xixica:Sozinha',                 // todo mundo saiu da call e ninguém voltou em 5 minutos
  COMANDO: 'Xixica:Sair',                    // /sair
  BUSCA_FALHOU: 'Xixica:BuscaFalhou',        // /tocar entrou na call mas a música não deu certo
  NAO_CONECTOU: 'Xixica:NaoConectou',        // nem chegou a entrar (o "Cheguei" não foi dito)
  DESLIGANDO: 'Xixica:Desligando',           // o bot está sendo desligado (ver desligar())
};
const FRASES_SAIDA = {
  [SAIDA.INATIVIDADE]: 'A fila acabou, voltei pra colmeia 🐝',
  [SAIDA.SOZINHA]: 'Fiquei sozinha na call, voltei pra colmeia 🐝',
  [SAIDA.COMANDO]: 'Saí da call 🐝',
  [SAIDA.BUSCA_FALHOU]: 'Saí da call',
  [SAIDA.NAO_CONECTOU]: null, // não entrou, então não tem o que anunciar
  [SAIDA.DESLIGANDO]: null,   // a frase é mandada pelo desligar(), que espera ela sair
};

// Garante um player na call de quem chamou o comando (/tocar).
// Devolve { player, criadoAgora }: o /tocar usa o criadoAgora pra tirar o bot da call se a busca falhar.
// Lança ErroMusica se a pessoa não estiver em call, se o bot estiver em OUTRA call
// (não deixa ninguém mexer numa call em que não está) ou se o bot não puder entrar no canal.
async function garantirPlayer(interaction) {
  const canal = interaction.member.voice.channel;
  if(!canal) throw new ErroMusica('Entre em um canal de voz primeiro');

  // um player por servidor: reaproveita se já existir
  const existente = client.lavalink.getPlayer(interaction.guildId);
  if(existente){
    if(existente.voiceChannelId !== canal.id){
      throw new ErroMusica(`Já estou em <#${existente.voiceChannelId}>, entre lá primeiro`);
    }
    return { player: existente, criadoAgora: false };
  }

  // Confere ANTES se dá pra entrar e falar no canal. Sem isto, quando falta permissão o
  // Discord ignora o pedido de entrar sem dar erro nenhum: o bot diria "Cheguei", o painel
  // mostraria a música tocando, e ninguém ouviria nada.
  // (=== false de propósito: se o discord.js não souber responder, não bloqueia; e só confere
  // quando o próprio bot está no cache de membros, que é de onde saem as permissões dele)
  if(canal.guild.members.me){
    if(canal.joinable === false){
      throw new ErroMusica(
        canal.full
          ? `Não consigo entrar em <#${canal.id}>: o canal está cheio`
          : `Não consigo entrar em <#${canal.id}>: me falta a permissão de Ver o canal ou de Conectar`,
      );
    }
    if(canal.speakable === false){
      throw new ErroMusica(`Não consigo tocar em <#${canal.id}>: me falta a permissão de Falar`);
    }
  }

  const player = client.lavalink.createPlayer({
    guildId: interaction.guildId,
    voiceChannelId: canal.id,
    textChannelId: interaction.channelId,
    selfDeaf: true,
    volume: 100,
  });
  try {
    await player.connect();
  } catch (erro) {
    await player.destroy(SAIDA.NAO_CONECTOU).catch(console.error);
    throw erro;
  }
  // "cheguei" interessa ao servidor inteiro: vai pro chat (o "saí" sai do playerDestroy).
  // O link do painel pode ir público: sozinho ele não dá acesso a nada (precisa entrar com o
  // Discord E estar nesta call). <...> em volta evita o cartão de prévia do link no chat.
  // Ele só vale enquanto o bot estiver na call: a mensagem é anotada pra ser apagada na saída.
  // (Sem await: o /tocar tem 3 segundos pra responder ao Discord, e isto não pode atrasar ele.)
  apagarLinkDoPainel(player.guildId); // sobrou de uma call anterior? (ex.: o PC desligou de repente)
  // (Promise.resolve: sem o canal no cache, o falarNoChat não devolve nada)
  Promise.resolve(falarNoChat(player, `🐝 Cheguei em <#${canal.id}> · painel: <${PAINEL_URL}>`)).then((mensagem) => {
    if(!mensagem) return;
    guardarLink(player.guildId, mensagem.channelId, mensagem.id);
    // o bot saiu da call antes da mensagem chegar ao Discord: apaga já
    if(client.lavalink.getPlayer(player.guildId) !== player) apagarLinkDoPainel(player.guildId);
  });
  return { player, criadoAgora: true };
}

// Dois timers de "sair da call", um de cada tipo por servidor:
// - inatividade: a fila acabou e nada voltou a tocar (o trackStart cancela);
// - sozinha: não tem mais ninguém ouvindo (alguém entrar na call cancela).
const timersInatividade = new Map();
const timersSozinha = new Map();

function cancelar(timers, guildId) {
  clearTimeout(timers.get(guildId));
  timers.delete(guildId);
}

// Agenda a saída da call daqui a "tempo", se a situação continuar a mesma até lá.
// aindaVale(player): confere na hora de sair (a situação pode ter mudado sem cancelar o timer).
function agendarSaida(timers, player, tempo, motivo, aindaVale) {
  cancelar(timers, player.guildId);
  const timer = setTimeout(async () => {
    timers.delete(player.guildId);
    // confere se é o mesmo player (ninguém usou /sair nesse meio-tempo)
    if(client.lavalink.getPlayer(player.guildId) !== player || !aindaVale(player)) return;
    // a mensagem de saída sai do playerDestroy, escolhida pelo motivo
    await player.destroy(motivo).catch(console.error);
  }, tempo);
  timers.set(player.guildId, timer);
}

// A fila acabou de verdade (e a rádio não assumiu): sai se nada voltar a tocar em 10 minutos.
// Se um dia algum comando criar um player SEM música, ele também precisa chamar isto:
// o queueEnd nunca dispararia e o bot ficaria na call.
function agendarSaidaPorInatividade(player) {
  agendarSaida(timersInatividade, player, TEMPO_PARA_SAIR, SAIDA.INATIVIDADE,
    (p) => !p.playing && !p.queue.current);
}

// Alguém entrou ou saiu do canal do bot: a votação pra pular e o "estou sozinha?" dependem
// de quem está ouvindo.
async function revisarCall(player) {
  const ouvintes = ouvintesDe(player.guildId);

  // Votação: quem saiu leva o voto, e a maioria muda. Se os votos de quem ficou bastam, pula
  // (aí o trackStart avisa o painel); senão, só a contagem mudou.
  const pulada = await revisarVotacao(player, ouvintes).catch(console.error);
  if(!pulada) notificar(player.guildId);

  // Sozinha: sem ninguém ouvindo, não faz sentido seguir tocando a fila inteira pra ninguém.
  if(ouvintes.length === 0){
    agendarSaida(timersSozinha, player, TEMPO_SOZINHA, SAIDA.SOZINHA,
      (p) => ouvintesDe(p.guildId).length === 0);
  } else {
    cancelar(timersSozinha, player.guildId);
  }
}

client.on(Events.VoiceStateUpdate, (antes, depois) => {
  // só interessa entrar/sair/trocar de canal (mutar e ensurdecer também disparam este evento)
  if(antes.channelId === depois.channelId) return;
  const player = client.lavalink.getPlayer(depois.guild.id);
  if(!player) return;
  // ...e só se for no canal do bot (aqui a lib já atualizou o voiceChannelId, se moveram o bot)
  if(antes.channelId !== player.voiceChannelId && depois.channelId !== player.voiceChannelId) return;
  revisarCall(player).catch(console.error);
});

// ---------- Eventos do player ----------
// A lógica que não depende do Discord (fila justa, histórico, rádio) está no eventos.js.
// Aqui fica o que é do Discord: os timers de saída e as frases no chat.

ligarEventos(client.lavalink, {
  notificar,
  avisar,
  ouvintes: ouvintesDe,
  aoFicarSemMusica: agendarSaidaPorInatividade,
});

// começou a tocar algo: cancela a saída por inatividade, se houver
client.lavalink.on('trackStart', (player) => cancelar(timersInatividade, player.guildId));

client.lavalink.on('playerSocketClosed', (player, payload) => {
  console.error(`Conexão de voz fechou: código ${payload.code}, motivo: ${payload.reason}`);
});

client.lavalink.on('playerDestroy', (player, motivo) => {
  console.log(`Player destruído (motivo: ${motivo})`);
  // o player não existe mais (ex.: /sair): cancela as saídas agendadas, se houver
  cancelar(timersInatividade, player.guildId);
  cancelar(timersSozinha, player.guildId);
  // a lib remove o player do manager ANTES de emitir este evento,
  // então o painel recebe { atual: null, proximas: [] } (bot fora da call)
  notificar(player.guildId);
  // fora da call, o link do painel não leva a nada: a mensagem "Cheguei" sai do chat
  apagarLinkDoPainel(player.guildId);

  // qualquer outro motivo veio da lib: alguém desconectou o bot pelo Discord ("Disconnected"),
  // o canal foi apagado, o Lavalink caiu...
  const frase = motivo in FRASES_SAIDA ? FRASES_SAIDA[motivo] : 'Fui desconectado da call';
  if(frase) falarNoChat(player, frase);
});

// ---------- Slash commands e botões ----------
// O que cada comando faz está no comandos.js; aqui eles só recebem o que depende do Discord.

const comandos = criarComandos({
  lavalink: client.lavalink,
  ping: () => client.ws.ping,
  painelUrl: PAINEL_URL,
  notificar,
  avisar,
  ouvintes: ouvintesDe,
  garantirPlayer,
  sairDaCall: (player, motivo) => player.destroy(motivo === 'comando' ? SAIDA.COMANDO : SAIDA.BUSCA_FALHOU),
});

client.on(Events.InteractionCreate, (interaction) => comandos.tratar(interaction));

client.once(Events.ClientReady, async (c) => {
  console.log(`Bot online como ${c.user.tag}`);
  await client.lavalink.init({ id: c.user.id, username: c.user.username });

  // Acabou de ligar: o bot não está em call nenhuma. Um link do painel anotado aqui ficou de
  // quando o XIXICA foi fechado à força (sem tempo de apagar): apaga agora.
  for(const guildId of servidoresComLink()) apagarLinkDoPainel(guildId);

  // Comandos em dia: se a lista mudou desde a última vez que foi enviada ao Discord (ex.: o
  // projeto foi atualizado), envia de novo. Com GUILD_ID no .env valem só naquele servidor;
  // sem, em todos (igual ao "npm run deploy", que continua existindo).
  // Se falhar, o bot segue funcionando com os comandos que o Discord já conhece.
  try {
    const guildId = process.env.GUILD_ID || undefined;
    if(comandosMudaram(c.user.id, guildId)){
      await c.application.commands.set(DEFINICOES, guildId);
      anotarComandos(c.user.id, guildId);
      console.log(`Comandos atualizados no Discord (${guildId ? `servidor ${guildId}` : 'todos os servidores'})`);
    }
  } catch (erro) {
    console.error('Não consegui atualizar os comandos no Discord (rode "npm run deploy" pra ver o motivo):', erro.message);
  }
});

client.login(process.env.DISCORD_TOKEN);

// ---------- Desligar com educação ----------
// Sem isto, quando o processo morre o bot fica "fantasma" na call por um tempo, sem avisar.
// Aqui ele avisa no chat, sai de cada call e só então desconecta do Discord.
// Sinais: Ctrl+C (SIGINT), fechar a janela do terminal no Windows (SIGHUP; o Windows dá
// uns 5 segundos antes de matar o processo) e o pedido de encerrar de outro programa (SIGTERM).
let desligando = false;
async function desligar(sinal) {
  if(desligando) return; // Ctrl+C duas vezes, ou dois sinais juntos
  desligando = true;
  console.log(`Desligando (${sinal})...`);
  // se algo travar (ex.: Discord sem responder), sai assim mesmo
  setTimeout(() => process.exit(0), 4000).unref();

  // a cópia ([...]) é de propósito: o destroy tira o player da lista durante o laço
  // oxlint-disable-next-line unicorn/no-useless-spread
  for(const player of [...client.lavalink.players.values()]){
    await falarNoChat(player, 'Fui desligado, até a próxima 👋');
    // espera o link sair antes de desconectar (o playerDestroy também tenta, mas sem esperar)
    await apagarLinkDoPainel(player.guildId);
    await player.destroy(SAIDA.DESLIGANDO).catch(console.error);
  }
  await client.destroy();
  process.exit(0);
}
for(const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']){
  process.on(sinal, () => desligar(sinal));
}
// Ligado pelo scripts/iniciar.js: ele pede pra desligar por mensagem (sem janela, como na
// bandeja, não tem Ctrl+C pra chegar aqui).
if(process.send){
  process.on('message', (mensagem) => { if(mensagem === 'desligar') desligar('pedido do iniciar'); });
}
