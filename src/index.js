import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { LavalinkManager } from 'lavalink-client';
import { ErroMusica, mensagemDeErro, adicionar, buscar, pular, listarFila, remover } from './musica.js';
import { iniciarServidor } from './web.js';
import { criarSessao, VALIDADE_SESSAO } from './sessoes.js';

// quanto tempo o bot espera na call depois que a fila acaba
const TEMPO_PARA_SAIR = 2 * 60 * 1000; // 2 minutos

// endereço base do link que o /painel manda (o Express serve o painel nele)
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
      id: 'local',
      host: '127.0.0.1',
      port: 2333,
      authorization: process.env.LAVALINK_PASSWORD,
    },
  ],
  // quando a lib precisa pedir algo ao Discord (ex: "entrar no canal"), usa a conexão do bot
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  client: { id: process.env.CLIENT_ID, username: 'BotMusica' },
  autoSkip: true, // quando uma música acaba, toca a próxima da fila sozinho
});

// repassa TODOS os eventos crus do Discord pra lib (é aqui que vão as credenciais de voz)
client.on('raw', (dados) => client.lavalink.sendRawData(dados));

client.lavalink.nodeManager.on('connect', (node) => console.log(`Lavalink conectado (${node.id})`));
client.lavalink.nodeManager.on('error', (node, erro) => console.error('Erro no Lavalink:', erro));

// Painel (Express + Socket.IO) no mesmo processo. notificar(guildId) manda a fila atual
// pra todo mundo que está vendo aquele servidor no painel.
// Quando chamar: sempre que a fila mudar E já estiver no estado final (ver os eventos abaixo).
const { notificar } = iniciarServidor(client.lavalink);

// 3723000 -> "62:03" (mm:ss)
function formatarDuracao(ms) {
  const totalSegundos = Math.floor(ms / 1000);
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
}

// duração de uma música do musica.js: numa live a duração não faz sentido
function exibirDuracao(musica) {
  return musica.aoVivo ? 'AO VIVO' : formatarDuracao(musica.duracao);
}

// corta textos longos: encurtar('Uma música com nome enorme', 10) -> 'Uma músic…'
function encurtar(texto, max) {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

// pega o player do servidor ou lança um erro com mensagem pro usuário
function pegarPlayer(guildId) {
  const player = client.lavalink.getPlayer(guildId);
  if(!player) throw new ErroMusica('Não estou tocando nada');
  return player;
}

// Quem pediu, no formato que o musica.js usa pro "pedida por".
// displayName: o apelido no servidor (ou o nome global), o mesmo que aparece no Discord.
// O mesmo formato vale pro /tocar e pra sessão do painel, então os dois mostram o mesmo nome.
function quemPediu(interaction) {
  return { id: interaction.user.id, username: interaction.member?.displayName ?? interaction.user.username };
}

// Garante um player na call de quem chamou o comando (/tocar e /painel precisam disso).
// Devolve { player, criadoAgora }: o /tocar usa o criadoAgora pra destruir o player se a busca falhar.
// Lança ErroMusica se a pessoa não estiver em call ou se o bot estiver em OUTRA call
// (não deixa ninguém mexer numa call em que não está).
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
    await player.destroy().catch(console.error);
    throw erro;
  }
  return { player, criadoAgora: true };
}

// ---------- Eventos do player: o bot falando sozinho ----------

// timers de "sair da call", um por servidor
const timersSaida = new Map();

client.lavalink.on('trackStart', (player, track) => {
  // começou a tocar algo: cancela a saída agendada, se houver
  clearTimeout(timersSaida.get(player.guildId));
  timersSaida.delete(player.guildId);

  // aqui a música nova já é a queue.current: momento certo de atualizar o painel
  notificar(player.guildId);

  const canal = client.channels.cache.get(player.textChannelId);
  canal?.send(`🎵 Tocando agora: **${track.info.title}** - ${track.info.author}`)
    .catch(console.error);
});

// a música não conseguiu tocar (ex.: o YouTube recusou o vídeo)
client.lavalink.on('trackError', (player, track, payload) => {
  console.error('Erro ao tocar:', track?.info?.title, payload.exception);
  const canal = client.channels.cache.get(player.textChannelId);
  canal?.send(`❌ Não consegui tocar **${track?.info?.title ?? 'a música'}**`).catch(console.error);
});

client.lavalink.on('trackStuck', (player, track, payload) => {
  console.error('Música travou:', track?.info?.title, payload);
});

// logs pra investigar problemas: por que a música acabou, se a conexão de voz caiu, etc.
// Sem notificar aqui: o trackEnd roda antes da próxima música virar a queue.current,
// então o painel receberia um estado "pela metade". Quem avisa é o trackStart ou o queueEnd.
client.lavalink.on('trackEnd', (player, track, payload) => {
  console.log(`Música terminou: ${track?.info?.title} (motivo: ${payload.reason})`);
});
client.lavalink.on('playerSocketClosed', (player, payload) => {
  console.error(`Conexão de voz fechou: código ${payload.code}, motivo: ${payload.reason}`);
});
client.lavalink.on('playerDestroy', (player, motivo) => {
  console.log(`Player destruído (motivo: ${motivo})`);
  // o player não existe mais (ex.: /sair): cancela a saída agendada, se houver
  clearTimeout(timersSaida.get(player.guildId));
  timersSaida.delete(player.guildId);
  // a lib remove o player do manager ANTES de emitir este evento,
  // então o painel recebe { atual: null, proximas: [] } (bot fora da call)
  notificar(player.guildId);
});

client.lavalink.on('queueEnd', (player) => {
  // a lib já zerou a queue.current: o painel mostra a fila vazia
  notificar(player.guildId);
  agendarSaida(player);
});

// Agenda a saída da call daqui a TEMPO_PARA_SAIR, se nada voltar a tocar até lá
// (o trackStart cancela). Chamada no queueEnd e quando um player nasce sem música
// (/painel): nesse caso o queueEnd nunca dispara e, sem isto, o bot ficaria na call pra sempre.
function agendarSaida(player) {
  clearTimeout(timersSaida.get(player.guildId));

  const timer = setTimeout(async () => {
    timersSaida.delete(player.guildId);
    // confere se é o mesmo player (ninguém usou /sair) e se continua sem tocar nada
    if(client.lavalink.getPlayer(player.guildId) !== player) return;
    if(player.playing || player.queue.current) return;

    try {
      await player.destroy();
      const canal = client.channels.cache.get(player.textChannelId);
      await canal?.send('A fila acabou, saí da call 👋');
    } catch (erro) {
      console.error(erro);
    }
  }, TEMPO_PARA_SAIR);

  timersSaida.set(player.guildId, timer);
}

client.once(Events.ClientReady, async (c) => {
  console.log(`Bot online como ${c.user.tag}`);
  await client.lavalink.init({ id: c.user.id, username: c.user.username });
});

// ---------- Slash commands: só recebem o comando e chamam o musica.js ----------

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if(!interaction.isChatInputCommand()) return;

    if(interaction.commandName === 'ping'){
      await interaction.reply(`Pong! Latência: ${client.ws.ping}ms`);
    }

    if(interaction.commandName === 'tocar'){
      // Antes do deferReply: se a pessoa não estiver em call ou o bot estiver em outra,
      // o erro sai como resposta ephemeral (pelo catch lá de baixo), visível só pra ela
      const { player, criadoAgora } = await garantirPlayer(interaction);
      const busca = interaction.options.getString('busca');

      // a busca pode passar dos 3 segundos, então avisa o Discord que a resposta vem depois
      await interaction.deferReply();

      // Se o player acabou de ser criado e nada chegou a tocar, o queueEnd nunca dispara
      // e o bot ficaria na call pra sempre. Nesses casos quem destrói o player é o próprio /tocar.
      let musica;
      try {
        // buscar lança ErroMusica se não achar nada; no Discord não tem escolha: vai o 1º resultado
        const [primeira] = await buscar(player, busca, quemPediu(interaction));
        musica = await adicionar(player, primeira);
      } catch (erro) {
        if(criadoAgora) await player.destroy().catch(console.error);
        throw erro; // o catch lá de baixo avisa o usuário
      }

      // fora do try: se a resposta falhar, a música já está tocando e o bot não deve sair da call
      // a lib não emite evento quando algo entra na fila: avisa o painel na mão
      // (se nada estava tocando, o trackStart logo em seguida avisa de novo, sem problema)
      notificar(interaction.guildId);
      // o "Tocando agora" quem manda é o evento trackStart
      await interaction.editReply(`✅ Adicionada: **${musica.titulo}** - ${musica.autor}`);
    }

    if(interaction.commandName === 'painel'){
      // coloca o bot na call de quem chamou (ou confirma que ele já está nela)
      const { player, criadoAgora } = await garantirPlayer(interaction);
      // player novo e sem música: o queueEnd nunca vai disparar, então a saída é agendada aqui
      // (se alguém adicionar música pelo painel antes disso, o trackStart cancela)
      if(criadoAgora) agendarSaida(player);

      // o link é um "ingresso" pessoal: vale pra este servidor, como esta pessoa
      const { id, username } = quemPediu(interaction);
      const token = criarSessao({ guildId: interaction.guildId, userId: id, nome: username });
      const horas = Math.round(VALIDADE_SESSAO / (60 * 60 * 1000));

      // ephemeral: só quem pediu vê o link. Num canal de texto, o servidor inteiro veria
      // e poderia usar o painel no nome dessa pessoa.
      await interaction.reply({
        content:
          `🎛️ **Seu painel:** ${PAINEL_URL}/?token=${token}\n` +
          `-# Link pessoal: as músicas que você adicionar aparecem no seu nome. ` +
          `Não compartilhe. Vale por ${horas > 0 ? `${horas}h` : 'pouco tempo'}.`,
        flags: MessageFlags.Ephemeral,
      });

      // o bot pode ter acabado de entrar na call: quem já está com o painel aberto vê na hora
      notificar(interaction.guildId);
    }

    if(interaction.commandName === 'pular'){
      // sem notificar aqui: logo depois do skip a queue.current ainda é a música antiga.
      // Quem avisa o painel é o trackStart (próxima música) ou o queueEnd (era a última).
      const pulada = await pular(pegarPlayer(interaction.guildId));
      await interaction.reply(`⏭️ Pulei: **${pulada.titulo}**`);
    }

    if(interaction.commandName === 'fila'){
      const { atual, proximas } = listarFila(pegarPlayer(interaction.guildId));
      if(!atual && proximas.length === 0){
        await interaction.reply('A fila está vazia');
        return;
      }

      const linhas = [];
      if(atual){
        linhas.push(`🎵 **Tocando agora:** ${encurtar(atual.titulo, 80)} - ${encurtar(atual.autor, 30)} \`${exibirDuracao(atual)}\``);
      }
      if(proximas.length > 0){
        linhas.push('', '**Próximas:**');
        // Limite de 2000 caracteres do Discord: no máximo 10 linhas, e cada parte da linha
        // tem tamanho máximo (~150 caracteres por linha no pior caso, ~1700 no total)
        proximas.slice(0, 10).forEach((musica, i) => {
          linhas.push(`${i + 1}. ${encurtar(musica.titulo, 60)} - ${encurtar(musica.autor, 30)} \`${exibirDuracao(musica)}\` (pedida por ${encurtar(musica.pedidoPor, 32)})`);
        });
        if(proximas.length > 10){
          linhas.push(`... e mais ${proximas.length - 10}`);
        }
      }

      await interaction.reply(linhas.join('\n'));
    }

    if(interaction.commandName === 'remover'){
      // pro usuário a fila começa em 1, no array começa em 0
      const posicao = interaction.options.getInteger('posicao') - 1;
      const removida = await remover(pegarPlayer(interaction.guildId), posicao);
      // remover da fila não gera evento na lib: avisa o painel na mão
      notificar(interaction.guildId);
      await interaction.reply(`🗑️ Removi: **${removida.titulo}**`);
    }

    if(interaction.commandName === 'sair'){
      const player = client.lavalink.getPlayer(interaction.guildId);
      if(player){
        await player.destroy();
        await interaction.reply('Saí da call');
      } else {
        await interaction.reply('Não estou em nenhuma call');
      }
    }
  } catch (erro) {
    // mesma regra do painel: ErroMusica mostra a mensagem dele, o resto vira mensagem genérica
    const mensagem = mensagemDeErro(erro);

    // avisa o usuário, mas só se ainda não respondemos (responder duas vezes gera outro erro)
    // o próprio aviso também pode falhar (ex.: interação expirou), então não deixa derrubar o bot
    if(interaction.isRepliable() && !interaction.replied){
      if(interaction.deferred){
        // depois do deferReply só dá pra usar editReply (senão fica "pensando..." para sempre)
        await interaction.editReply(mensagem).catch(console.error);
      } else {
        await interaction.reply({
          content: mensagem,
          flags: MessageFlags.Ephemeral,
        }).catch(console.error);
      }
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
