import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import {
  joinVoiceChannel,
  getVoiceConnection,
  createAudioPlayer,
  createAudioResource,
} from '@discordjs/voice';

// caminho do teste.mp3 na raiz do projeto, independente de onde o node foi rodado
const arquivoTeste = fileURLToPath(new URL('../teste.mp3', import.meta.url));

// GuildVoiceStates: necessário para saber em qual canal de voz o usuário está
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, (c) => {
  console.log(`Bot online como ${c.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if(!interaction.isChatInputCommand()) return;

    if(interaction.commandName === 'ping'){
      await interaction.reply(`Pong! Latência: ${client.ws.ping}ms`);
    }

    if(interaction.commandName === 'entrar'){
      const canal = interaction.member.voice.channel;
      if(!canal){
        await interaction.reply({
          content: 'Tem que tá no canal né POHA',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const conexao = joinVoiceChannel({
        channelId: canal.id,
        guildId: canal.guild.id,
        adapterCreator: canal.guild.voiceAdapterCreator,
      });

      const player = createAudioPlayer();
      // sem isso, um erro no áudio derruba o bot inteiro
      player.on('error', (erro) => console.error(erro));

      const recurso = createAudioResource(arquivoTeste);
      conexao.subscribe(player);
      player.play(recurso);

      await interaction.reply('Tocando!');
    }

    if(interaction.commandName === 'sair'){
      const conexao = getVoiceConnection(interaction.guildId);
      if(conexao){
        conexao.destroy();
        await interaction.reply('Saí da call');
      } else {
        await interaction.reply('Não estou em nenhuma call');
      }
    }
  } catch (erro) {
    console.error(erro);

    // avisa o usuário, mas só se ainda não respondemos (responder duas vezes gera outro erro)
    if(interaction.isRepliable() && !interaction.replied && !interaction.deferred){
      // o próprio aviso também pode falhar (ex.: interação expirou), então não deixa derrubar o bot
      await interaction.reply({
        content: 'Deu erro ao executar esse comando 😕',
        flags: MessageFlags.Ephemeral,
      }).catch(console.error);
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
