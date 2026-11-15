// Envia a lista de comandos pro Discord na mão: npm run deploy
// O bot já faz isso sozinho ao ligar, quando a lista muda (ver o index.js). Este script fica
// pra quando você quer ver o erro na hora, trocar de modo (GUILD_ID) ou apagar os comandos:
//   npm run deploy              -> envia a lista
//   npm run deploy -- --limpar  -> apaga os comandos do modo atual
import { REST, Routes } from 'discord.js';
import { DEFINICOES, anotarComandos } from './comandos.js';

// 0. Conferir se as variáveis do .env existem (GUILD_ID é opcional, ver o passo 2)
const variaveis = ['DISCORD_TOKEN', 'CLIENT_ID'];
const faltando = variaveis.filter((nome) => !process.env[nome]);

if (faltando.length > 0) {
  console.error(`Faltam variáveis no .env: ${faltando.join(', ')}`);
  console.error('Confira o arquivo .env e rode com: node --env-file=.env src/deploy-commands.js');
  process.exit(1);
}

// 1. Cliente REST com o token do bot
const rest = new REST().setToken(process.env.DISCORD_TOKEN);

// 2. Enviar pro Discord. Dois jeitos:
//   - com GUILD_ID no .env: os comandos valem só naquele servidor (bom pra testar);
//   - sem GUILD_ID: valem em TODOS os servidores em que o bot estiver.
// Quem trocar de um pro outro fica com os comandos duplicados no servidor de teste:
// o comando global e o do servidor. Pra limpar: npm run deploy -- --limpar
// (apaga os comandos do modo atual: os do GUILD_ID, se tiver, ou os globais).
const guildId = process.env.GUILD_ID || undefined;
const rota = guildId
  ? Routes.applicationGuildCommands(process.env.CLIENT_ID, guildId)
  : Routes.applicationCommands(process.env.CLIENT_ID);
const limpar = process.argv.includes('--limpar');
const onde = guildId ? `no servidor ${guildId}` : 'em todos os servidores (global)';
try {
  console.log(`${limpar ? 'Apagando' : 'Registrando'} comandos ${onde}...`);
  // registrar = mandar a lista inteira; apagar = mandar uma lista vazia
  await rest.put(rota, { body: limpar ? [] : DEFINICOES.map((comando) => comando.toJSON()) });
  // anota o que foi feito, pro bot saber ao ligar se precisa enviar de novo
  anotarComandos(process.env.CLIENT_ID, guildId, limpar);
  console.log(limpar ? 'Comandos apagados!' : 'Comandos registrados!');
} catch (erro) {
  // Os erros mais comuns, em português (o do GUILD_ID errado é fácil de cometer: copiar o
  // ID do bot, ou de outro servidor, no lugar do ID do servidor)
  if (erro.code === 50001 || erro.code === 10004) {
    console.error(`O GUILD_ID do .env (${guildId}) não é de um servidor em que este bot está.`);
    console.error('Confira o ID (clique direito no ícone do servidor > Copiar ID do servidor) e se o bot foi convidado pra ele.');
    console.error('Ou deixe o GUILD_ID vazio pra os comandos valerem em todos os servidores.');
  } else if (erro.status === 401) {
    console.error('O Discord recusou o DISCORD_TOKEN do .env. Gere um novo no Developer Portal (Bot > Reset Token).');
  } else {
    console.error(erro);
  }
  process.exitCode = 1;
}
