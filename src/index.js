import { Client, Events, GatewayIntentBits } from 'discord.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, (c) => {
  console.log(`Bot online como ${c.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if(!interaction.isChatInputCommand()) return;
    if(interaction.commandName === 'ping'){
      await interaction.reply(`Pong! Latência: ${client.ws.ping}ms`);
    }
  } catch (erro) {
    console.error(erro);
  }
});

client.login(process.env.DISCORD_TOKEN);