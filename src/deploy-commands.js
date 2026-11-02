import { REST, Routes, SlashCommandBuilder } from 'discord.js';

// 0. Conferir se as variáveis do .env existem (GUILD_ID é opcional, ver o passo 3)
const variaveis = ['DISCORD_TOKEN', 'CLIENT_ID'];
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
    .setName('tocar')
    .setDescription('Toca uma música do YouTube')
    .addStringOption((opcao) =>
      opcao
        .setName('busca')
        .setDescription('Nome da música ou link')
        .setRequired(true),
    ),
  new SlashCommandBuilder()
    .setName('pular')
    .setDescription('Pula para a próxima música'),
  new SlashCommandBuilder()
    .setName('fila')
    .setDescription('Mostra a música atual e as próximas'),
  new SlashCommandBuilder()
    .setName('remover')
    .setDescription('Remove uma música da fila')
    .addIntegerOption((opcao) =>
      opcao
        .setName('posicao')
        .setDescription('Número da música na /fila')
        .setRequired(true)
        .setMinValue(1),
    ),
  new SlashCommandBuilder()
    .setName('pausar')
    .setDescription('Pausa a música atual'),
  new SlashCommandBuilder()
    .setName('continuar')
    .setDescription('Continua a música pausada'),
  new SlashCommandBuilder()
    .setName('embaralhar')
    .setDescription('Embaralha as próximas músicas da fila'),
  new SlashCommandBuilder()
    .setName('repetir')
    .setDescription('Repete a fila ou a música atual')
    .addStringOption((opcao) =>
      opcao
        .setName('modo')
        .setDescription('O que repetir')
        .setRequired(true)
        // os valores são os modos do musica.js (MODOS_REPETIR)
        .addChoices(
          { name: 'A fila inteira', value: 'queue' },
          { name: 'Só a música atual', value: 'track' },
          { name: 'Nada (desligar)', value: 'off' },
        ),
    ),
  new SlashCommandBuilder()
    .setName('sair')
    .setDescription('Sai do canal de voz'),
].map((cmd) => cmd.toJSON()); // converte cada builder no formato que a API espera

// 2. Cliente REST com o token do bot
const rest = new REST().setToken(process.env.DISCORD_TOKEN);

// 3. Enviar pro Discord. Dois jeitos:
//   - com GUILD_ID no .env: os comandos valem só naquele servidor (bom pra testar);
//   - sem GUILD_ID: valem em TODOS os servidores em que o bot estiver.
// Quem trocar de um pro outro fica com os comandos duplicados no servidor de teste:
// o comando global e o do servidor. Pra limpar: npm run deploy -- --limpar
// (apaga os comandos do modo atual: os do GUILD_ID, se tiver, ou os globais).
const rota = process.env.GUILD_ID
  ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
  : Routes.applicationCommands(process.env.CLIENT_ID);
const limpar = process.argv.includes('--limpar');
const onde = process.env.GUILD_ID ? `no servidor ${process.env.GUILD_ID}` : 'em todos os servidores (global)';
try {
  console.log(`${limpar ? 'Apagando' : 'Registrando'} comandos ${onde}...`);
  // registrar = mandar a lista inteira; apagar = mandar uma lista vazia
  await rest.put(rota, { body: limpar ? [] : commands });
  console.log(limpar ? 'Comandos apagados!' : 'Comandos registrados!');
} catch (erro) {
  console.error(erro);
  process.exitCode = 1;
}