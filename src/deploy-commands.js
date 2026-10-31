import { REST, Routes, SlashCommandBuilder } from 'discord.js';

// 0. Conferir se as variáveis do .env existem
const variaveis = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID'];
const faltando = variaveis.filter((nome) => !process.env[nome]);

if (faltando.length > 0) {
  console.error(`Faltam variáveis no .env: ${faltando.join(', ')}`);
  console.error('Confira o arquivo .env e rode com: node --env-file=.env src/deploy-commands.js');
  process.exit(1);
}

// 1. Lista de comandos
const commands = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Responde com Pong!'),
  new SlashCommandBuilder()
    .setName('entrar')
    .setDescription('Entra no seu canal de voz e toca um som'),
  new SlashCommandBuilder()
    .setName('sair')
    .setDescription('Sai do canal de voz'),
].map((cmd) => cmd.toJSON()); // converte cada builder no formato que a API espera

// 2. Cliente REST com o token do bot
const rest = new REST().setToken(process.env.DISCORD_TOKEN);

// 3. Enviar pro Discord
try {
  console.log('Registrando comandos...');
  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: commands },
  );
  console.log('Comandos registrados!');
} catch (erro) {
  console.error(erro);
}