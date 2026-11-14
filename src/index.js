import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { LavalinkManager } from 'lavalink-client';
import {
  ErroMusica, MAX_FILA, MAX_POR_PLAYLIST, adicionar, adicionarVarias, buscar, continuar, embaralhar,
  listarFila, mensagemDeErro, pausar, pular, remover, repetir,
} from './musica.js';
import { iniciarServidor } from './web.js';

// quanto tempo o bot espera na call depois que a fila acaba
const TEMPO_PARA_SAIR = 10 * 60 * 1000; // 10 minutos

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

// Painel (Express + Socket.IO) no mesmo processo. Dois jeitos de falar com quem está no painel:
// - notificar(guildId): manda o ESTADO (a fila atual). Chamar sempre que a fila mudar E já
//   estiver no estado final (ver os eventos abaixo).
// - avisar(guildId, mensagem): manda um ACONTECIMENTO, que aparece e some (ex.: "não consegui tocar X").
const { notificar, avisar } = iniciarServidor(
  client.lavalink,
  localizarUsuario,
  () => client.user?.displayAvatarURL({ extension: 'png', size: 64 }) ?? null,
);

// Onde a pessoa está ouvindo o bot: { guildId, nome } se ela estiver no canal de voz de algum
// player, ou null. É a "autorização" do painel (o login só diz quem é; isto diz o que pode).
// O web.js recebe esta função pronta, sem importar o index.js (mesmo truque do lavalink).
// Não precisa perguntar nada ao Discord: com o intent GuildVoiceStates o bot mantém em cache
// quem está em qual canal de voz.
function localizarUsuario(userId) {
  for (const player of client.lavalink.players.values()) {
    const guild = client.guilds.cache.get(player.guildId);
    const estadoDeVoz = guild?.voiceStates.cache.get(userId);
    if (estadoDeVoz?.channelId && estadoDeVoz.channelId === player.voiceChannelId) {
      // o nome usado NESTE servidor (apelido), igual ao do quemPediu no /tocar
      const nome = estadoDeVoz.member?.displayName ?? null;
      return { guildId: player.guildId, nome };
    }
  }
  return null;
}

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

// o que o /repetir responde (e o /fila mostra) pra cada modo
const FRASES_REPETIR = {
  off: '➡️ Sem repetir',
  queue: '🔁 Repetindo a fila',
  track: '🔂 Repetindo a música atual',
};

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

// Garante um player na call de quem chamou o comando (/tocar).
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
    await player.destroy(SAIDA.NAO_CONECTOU).catch(console.error);
    throw erro;
  }
  // "entrei" interessa ao servidor inteiro: vai pro chat (o "saí" sai do playerDestroy).
  // O link do painel pode ir público: sozinho ele não dá acesso a nada (precisa entrar com o
  // Discord E estar nesta call). <...> em volta evita o cartão de prévia do link no chat.
  falarNoChat(player, `🐝 Cheguei em <#${canal.id}> · painel: <${PAINEL_URL}>`);
  return { player, criadoAgora: true };
}

// ---------- Eventos do player: o bot falando sozinho ----------

// Quem fica sabendo de quê:
// - "tocando agora" e "não consegui tocar X": quem está ouvindo, e essas pessoas estão no painel
//   (a fila já mostra a música atual; o erro vai como aviso pelo avisar);
// - "entrei" e "saí": o servidor inteiro, no chat.

// timers de "sair da call", um por servidor
const timersSaida = new Map();

// manda uma mensagem no canal de texto em que o player foi criado
// (devolve a Promise: quase ninguém espera, mas o desligar() precisa esperar a mensagem sair)
function falarNoChat(player, mensagem) {
  return client.channels.cache.get(player.textChannelId)?.send(mensagem).catch(console.error);
}

client.lavalink.on('trackStart', (player) => {
  // começou a tocar algo: cancela a saída agendada, se houver
  clearTimeout(timersSaida.get(player.guildId));
  timersSaida.delete(player.guildId);

  // aqui a música nova já é a queue.current: momento certo de atualizar o painel
  // (sem "Tocando agora" no chat: quem está no painel já vê)
  notificar(player.guildId);
});

// a música não conseguiu tocar (ex.: o YouTube recusou o vídeo): vai pro painel, não pro chat
client.lavalink.on('trackError', (player, track, payload) => {
  console.error('Erro ao tocar:', track?.info?.title, payload.exception);
  // (a lib segue sozinha pra próxima, se houver; o painel vê pela fila)
  avisar(player.guildId, `Não consegui tocar "${track?.info?.title ?? 'a música'}"`);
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
// Todas as saídas da call passam pelo playerDestroy, então a mensagem de saída mora SÓ aqui.
// O player.destroy(motivo) aceita um texto nosso como motivo, e ele chega neste evento:
// cada caminho passa o seu, e aqui se escolhe a frase.
const SAIDA = {
  INATIVIDADE: 'Xixica:Inatividade',         // a fila acabou e ninguém pôs nada em 10 minutos
  COMANDO: 'Xixica:Sair',                    // /sair
  BUSCA_FALHOU: 'Xixica:BuscaFalhou',        // /tocar entrou na call mas a música não deu certo
  NAO_CONECTOU: 'Xixica:NaoConectou',        // nem chegou a entrar (o "Cheguei" não foi dito)
  DESLIGANDO: 'Xixica:Desligando',           // o bot está sendo desligado (ver desligar())
};
const FRASES_SAIDA = {
  [SAIDA.INATIVIDADE]: 'A fila acabou, voltei pra colmeia 🐝',
  [SAIDA.COMANDO]: 'Saí da call 🐝',
  [SAIDA.BUSCA_FALHOU]: 'Saí da call',
  [SAIDA.NAO_CONECTOU]: null, // não entrou, então não tem o que anunciar
  [SAIDA.DESLIGANDO]: null,   // a frase é mandada pelo desligar(), que espera ela sair
};

client.lavalink.on('playerDestroy', (player, motivo) => {
  console.log(`Player destruído (motivo: ${motivo})`);
  // o player não existe mais (ex.: /sair): cancela a saída agendada, se houver
  clearTimeout(timersSaida.get(player.guildId));
  timersSaida.delete(player.guildId);
  // a lib remove o player do manager ANTES de emitir este evento,
  // então o painel recebe { atual: null, proximas: [] } (bot fora da call)
  notificar(player.guildId);

  // qualquer outro motivo veio da lib: alguém desconectou o bot pelo Discord ("Disconnected"),
  // o canal foi apagado, o Lavalink caiu...
  const frase = motivo in FRASES_SAIDA ? FRASES_SAIDA[motivo] : 'Fui desconectado da call';
  if(frase) falarNoChat(player, frase);
});

client.lavalink.on('queueEnd', (player) => {
  // a lib já zerou a queue.current: o painel mostra a fila vazia
  notificar(player.guildId);
  agendarSaida(player);
});

// Agenda a saída da call daqui a TEMPO_PARA_SAIR, se nada voltar a tocar até lá
// (o trackStart cancela). Chamada no queueEnd. Se um dia algum comando criar um player SEM
// música, ele também precisa chamar isto: o queueEnd nunca dispararia e o bot ficaria na call.
function agendarSaida(player) {
  clearTimeout(timersSaida.get(player.guildId));

  const timer = setTimeout(async () => {
    timersSaida.delete(player.guildId);
    // confere se é o mesmo player (ninguém usou /sair) e se continua sem tocar nada
    if(client.lavalink.getPlayer(player.guildId) !== player) return;
    if(player.playing || player.queue.current) return;

    // a mensagem "A fila acabou, saí da call" sai do playerDestroy, escolhida pelo motivo
    await player.destroy(SAIDA.INATIVIDADE).catch(console.error);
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
      // No Discord não tem tela pra escolher, então o /tocar decide sozinho:
      // - texto ou link de vídeo: o 1º resultado;
      // - link de vídeo DENTRO de playlist (watch?v=X&list=Y, ex.: um "Mix"): só aquele vídeo.
      //   Quem cola um link assim quase sempre queria a música, não as 25+ do mix;
      // - link de playlist pura (playlist?list=Y): a playlist inteira, até MAX_POR_PLAYLIST.
      // (No painel, a pessoa escolhe entre "só esta música" e "playlist inteira".)
      let resposta;
      try {
        // buscar lança ErroMusica se não achar nada
        const resultado = await buscar(player, busca, quemPediu(interaction));
        if(resultado.tipo === 'playlist' && !resultado.selecionada){
          const { adicionadas, total } = await adicionarVarias(player, resultado.tracks);
          resposta = `🍯 Adicionadas ${adicionadas} músicas de **${resultado.nome}**` +
            (adicionadas < total ? ` (de ${total}: o limite é ${MAX_POR_PLAYLIST} por vez e ${MAX_FILA} na fila)` : '');
        } else {
          const escolhida = resultado.tipo === 'playlist' ? resultado.selecionada : resultado.tracks[0];
          const musica = await adicionar(player, escolhida);
          resposta = `🍯 Adicionada: **${musica.titulo}** - ${musica.autor}`;
        }
      } catch (erro) {
        // o "Cheguei" já foi dito, então o playerDestroy anuncia a saída (motivo BUSCA_FALHOU)
        if(criadoAgora) await player.destroy(SAIDA.BUSCA_FALHOU).catch(console.error);
        throw erro; // o catch lá de baixo avisa o usuário
      }

      // fora do try: se a resposta falhar, a música já está tocando e o bot não deve sair da call
      // a lib não emite evento quando algo entra na fila: avisa o painel na mão
      // (se nada estava tocando, o trackStart logo em seguida avisa de novo, sem problema)
      notificar(interaction.guildId);
      // o "Tocando agora" quem manda é o evento trackStart
      await interaction.editReply(resposta);
    }

    if(interaction.commandName === 'pular'){
      // sem notificar aqui: logo depois do skip a queue.current ainda é a música antiga.
      // Quem avisa o painel é o trackStart (próxima música) ou o queueEnd (era a última).
      const pulada = await pular(pegarPlayer(interaction.guildId));
      await interaction.reply(`⏭️ Pulei: **${pulada.titulo}**`);
    }

    if(interaction.commandName === 'pausar'){
      const musica = await pausar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`⏸️ Pausei: **${musica.titulo}**`);
    }

    if(interaction.commandName === 'continuar'){
      const musica = await continuar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`▶️ Continuando: **${musica.titulo}**`);
    }

    if(interaction.commandName === 'embaralhar'){
      const quantas = await embaralhar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`🔀 Embaralhei as ${quantas} músicas da fila`);
    }

    if(interaction.commandName === 'repetir'){
      const modo = interaction.options.getString('modo');
      await repetir(pegarPlayer(interaction.guildId), modo);
      notificar(interaction.guildId);
      await interaction.reply(FRASES_REPETIR[modo]);
    }

    if(interaction.commandName === 'fila'){
      const { atual, proximas, pausado, repetir: modoRepetir } = listarFila(pegarPlayer(interaction.guildId));
      if(!atual && proximas.length === 0){
        await interaction.reply('A fila está vazia');
        return;
      }

      const linhas = [];
      if(atual){
        linhas.push(`${pausado ? '⏸️ **Pausada:**' : '🎵 **Tocando agora:**'} ${encurtar(atual.titulo, 80)} - ${encurtar(atual.autor, 30)} \`${exibirDuracao(atual)}\``);
      }
      if(modoRepetir !== 'off') linhas.push(FRASES_REPETIR[modoRepetir]);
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
      if(!player) throw new ErroMusica('Não estou em nenhuma call');
      // o "Saí da call" pro servidor inteiro sai do playerDestroy (motivo COMANDO);
      // a resposta ao comando fica só pra quem pediu, senão o chat teria a frase duas vezes
      await player.destroy(SAIDA.COMANDO);
      await interaction.reply({ content: 'Ok 🐝', flags: MessageFlags.Ephemeral });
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

  for(const player of [...client.lavalink.players.values()]){
    await falarNoChat(player, 'Fui desligado, até a próxima 👋');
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
