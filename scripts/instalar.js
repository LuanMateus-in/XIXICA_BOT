// O assistente de instalação: dois cliques no "Instalar XIXICA.bat" (ou npm run instalar).
// Faz sozinho tudo o que dá (Java, dependências, Lavalink, senhas) e pergunta só o que não dá
// pra adivinhar: o token e o Client Secret do bot e, se o painel for abrir de fora de casa,
// o domínio do ngrok. Confere cada resposta na hora (um token errado é avisado aqui, não
// quando o bot não ligar).
// Pode rodar de novo quando quiser: o que já está certo é mantido (Enter = manter).
// Nunca mostra segredos: o que é digitado neles aparece como ****.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  ARQUIVO_ENV, ARQUIVO_JAR, ARQUIVO_YML, ITENS_DA_COPIA, JAVA_MINIMO, NODE_MINIMO, RAIZ, VERSAO_LAVALINK, baixarLavalink,
  copiasGuardadas, cor, criarYml, dependenciasEmDia, temRefreshToken, discord, enderecoDeRetorno, existePrograma, gerarSenha, gravarEnv, gravarSenhaNoYml, lerEnv,
  PORTATIL, linkDeConvite, ngrokTemConta, rodarNpmInstall, secretValido, senhaDoYml, versaoDoJava, versaoDoNode, versaoPortatil,
} from './comum.js';

const WINDOWS = process.platform === 'win32';

// Sem terminal (as respostas vêm de um arquivo ou de outro programa, como nos testes): lê todas
// de uma vez, uma por linha, e não abre o navegador nem mexe na área de transferência.
const INTERATIVO = Boolean(process.stdin.isTTY);
const respostasProntas = INTERATIVO ? null : await lerRespostas();
async function lerRespostas() {
  let texto = '';
  for await (const pedaco of process.stdin) texto += pedaco;
  return texto.split(/\r?\n/);
}
// a próxima resposta pronta; acabaram: o instalador para (senão perguntaria pra sempre)
function proximaResposta() {
  if (respostasProntas.length === 0) {
    console.error('\nAs respostas acabaram antes do fim. Rode o instalador com dois cliques no "Instalar XIXICA.bat".');
    process.exit(1);
  }
  return respostasProntas.shift().trim();
}

// ---------- conversa ----------

let passo = 0;
const titulo = (texto) => console.log(`\n${cor.ciano(cor.negrito(`${++passo}. ${texto}`))}`);
const ok = (texto) => console.log(`   ${cor.verde('✔')} ${texto}`);
const aviso = (texto) => console.log(`   ${cor.amarelo('!')} ${texto}`);
const falha = (texto) => console.log(`   ${cor.vermelho('✖')} ${texto}`);
const explicar = (texto) => console.log(cor.apagado(`   ${texto}`));

async function perguntar(pergunta) {
  if (!INTERATIVO) {
    console.log(`   ${pergunta}`);
    return proximaResposta();
  }
  const leitor = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = await leitor.question(`   ${pergunta} `);
  leitor.close();
  return resposta.trim();
}

// sim ou não (Enter = o padrão, que aparece em maiúscula)
async function confirmar(pergunta, padrao = true) {
  const resposta = (await perguntar(`${pergunta} ${padrao ? '(S/n)' : '(s/N)'}`)).toLowerCase();
  return resposta ? resposta.startsWith('s') : padrao;
}

// Pergunta um segredo: o que a pessoa digita (ou cola) aparece como ****.
function perguntarSegredo(pergunta) {
  if (!INTERATIVO) {
    console.log(`   ${pergunta} ****`);
    return Promise.resolve(proximaResposta());
  }
  return new Promise((pronto) => {
    process.stdout.write(`   ${pergunta} `);
    const entrada = process.stdin;
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    let valor = '';
    const aoDigitar = (texto) => {
      for (const letra of texto) {
        if (letra === '\r' || letra === '\n') {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.off('data', aoDigitar);
          process.stdout.write('\n');
          pronto(valor.trim());
          return;
        }
        if (letra === '\u0003') {
          // Ctrl+C
          process.stdout.write('\n');
          process.exit(130);
        }
        if (letra === '\u007f' || letra === '\b') {
          if (valor) {
            valor = valor.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else if (letra >= ' ') {
          valor += letra;
          process.stdout.write('*');
        }
      }
    };
    entrada.on('data', aoDigitar);
  });
}

// abre um link no navegador padrão (sem terminal, só mostra o link)
function abrir(link) {
  if (!INTERATIVO) {
    console.log(cor.apagado(`   (link: ${link})`));
    return;
  }
  const [comando, args] = WINDOWS
    ? ['rundll32', ['url.dll,FileProtocolHandler', link]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [link]];
  spawn(comando, args, { detached: true, stdio: 'ignore' }).unref();
}

// copia um texto pra área de transferência (pra colar com Ctrl+V)
function copiar(texto) {
  if (!WINDOWS || !INTERATIVO) return false;
  return spawnSync('clip', { input: texto }).status === 0;
}

// Instala um programa pelo winget (o instalador de programas do Windows), mostrando o progresso.
// origem: 'msstore' pra um programa da Microsoft Store (o ngrok), ou nada (o catálogo normal).
function instalarComWinget(id, origem) {
  if (!WINDOWS || !existePrograma('winget', ['--version'])) return false;
  const args = ['install', '--id', id, '--exact', '--accept-source-agreements', '--accept-package-agreements'];
  if (origem) args.push('--source', origem);
  const resultado = spawnSync('winget', args, { stdio: 'inherit' });
  return resultado.status === 0;
}

// O Windows marca cada arquivo baixado da internet, e é por essa marca que ele mostra o aviso
// "O Windows protegeu o computador" toda vez que alguém abre um .bat daqui. A pessoa já
// confirmou que confia no XIXICA (abriu o instalador): tira a marca dos arquivos desta pasta,
// e o XIXICA.bat e o atalho abrem direto. Se falhar, nada quebra: só o aviso continua.
function tirarAvisoDoWindows() {
  if (!WINDOWS) return;
  const pasta = RAIZ.replace(/'/g, "''"); // aspas simples dobradas: o caminho entre '' no PowerShell
  spawnSync('powershell', ['-NoProfile', '-Command', `Get-ChildItem -LiteralPath '${pasta}' -Recurse -File | Unblock-File`], {
    stdio: 'ignore',
    timeout: 60000,
  });
}

// ---------- começo ----------

console.log(cor.negrito('\n🐝 Instalação do XIXICA'));
console.log(cor.apagado('   Vou fazer sozinho o que der e perguntar só o que precisa (uns 3 valores do Discord).'));
console.log(cor.apagado('   Pode rodar de novo quando quiser: o que já estiver certo fica (Enter mantém).'));
tirarAvisoDoWindows();

// Instalando de novo depois de desinstalar: o desinstalador pode ter guardado uma cópia das
// configurações em Documentos. Com ela volta o mesmo bot, o login do YouTube e o histórico, e o
// resto da instalação vira só apertar Enter.
let copiaUsada = null;
if (!existsSync(ARQUIVO_ENV)) {
  const [copia] = copiasGuardadas();
  if (copia) {
    console.log('');
    explicar(`Achei uma cópia das suas configurações (de ${copia.data}), feita quando o XIXICA foi desinstalado:`);
    explicar(`  ${copia.pasta}`);
    if (await confirmar('Usar ela? Volta o mesmo bot, o login do YouTube e o histórico.')) {
      for (const item of ITENS_DA_COPIA) {
        if (existsSync(join(copia.pasta, item))) cpSync(join(copia.pasta, item), RAIZ + item, { recursive: true });
      }
      ok('Configurações de volta: daqui pra frente, o que já estiver certo é só apertar Enter');
      copiaUsada = copia.pasta;
    }
  }
}
const env = lerEnv();

// ---------- 1. programas ----------
titulo('Programas');
if (PORTATIL) {
  // a versão portátil traz o Node e o Java dentro da pasta (runtime/) e atualiza sem o Git
  ok(`Node.js ${process.versions.node} e Java ${versaoDoJava() ?? '?'}: já vêm nesta pasta (versão portátil ${versaoPortatil()})`);
} else {
  if (versaoDoNode() < NODE_MINIMO) {
    falha(`O Node.js ${process.versions.node} é antigo demais (precisa do ${NODE_MINIMO} ou mais novo).`);
    if (await confirmar('Atualizar o Node.js agora?')) instalarComWinget('OpenJS.NodeJS.LTS');
    explicar('Feche esta janela e abra o "Instalar XIXICA.bat" de novo.');
    process.exit(1);
  }
  ok(`Node.js ${process.versions.node}`);

  const java = versaoDoJava();
  if (java !== null && java >= JAVA_MINIMO) {
    ok(`Java ${java}`);
  } else {
    aviso(java === null ? 'O Java não está instalado (o Lavalink, que toca o áudio, precisa dele).' : `O Java ${java} é antigo demais.`);
    if (await confirmar('Instalar o Java 21 agora?')) {
      if (instalarComWinget('EclipseAdoptium.Temurin.21.JRE')) ok('Java instalado');
      else falha('Não consegui instalar. Baixe o "JRE 21" em https://adoptium.net e rode este instalador de novo.');
    }
  }

  if (existePrograma('git')) {
    ok('Git');
  } else {
    aviso('O Git não está instalado (é com ele que o "Atualizar XIXICA" baixa as novidades).');
    if (await confirmar('Instalar o Git agora?')) {
      if (instalarComWinget('Git.Git')) ok('Git instalado');
      else falha('Não consegui instalar. Baixe em https://git-scm.com e rode este instalador de novo.');
    }
  }
}

// ---------- 2. dependências e Lavalink ----------
titulo('Dependências e Lavalink');
if (dependenciasEmDia()) {
  ok(PORTATIL ? 'Dependências e painel: já vêm prontos' : 'Dependências do bot e do painel');
} else if (PORTATIL) {
  falha('Faltam arquivos nesta pasta. Baixe o ZIP de novo na página de Releases e descompacte por cima (o .env e os dados ficam).');
  process.exit(1);
} else {
  explicar('Instalando as dependências (npm install, leva um minuto)...');
  if (await rodarNpmInstall()) ok('Dependências instaladas');
  else falha('O npm install falhou. Rode "npm install" nesta pasta pra ver o erro.');
}

if (existsSync(ARQUIVO_JAR)) {
  ok('Lavalink.jar');
} else {
  process.stdout.write(`   Baixando o Lavalink ${VERSAO_LAVALINK} (uns 100 MB)... `);
  try {
    await baixarLavalink((porcentagem) => porcentagem > 0 && process.stdout.write(`${porcentagem}% `));
    console.log('');
    ok('Lavalink baixado');
  } catch (erro) {
    console.log('');
    falha(`Não consegui baixar (${erro.message}). O XIXICA tenta de novo ao ligar.`);
  }
}

// a senha entre o bot e o Lavalink: ninguém digita, é gerada aqui
const senhaLavalink = env.LAVALINK_PASSWORD || gerarSenha();
gravarEnv({ LAVALINK_PASSWORD: senhaLavalink });
if (!existsSync(ARQUIVO_YML)) criarYml(senhaLavalink);
else if (senhaDoYml() !== senhaLavalink) gravarSenhaNoYml(senhaLavalink);
ok('Configuração do Lavalink (com uma senha gerada só pra ele)');

// ---------- 3. o bot no Discord ----------
titulo('O bot no Discord');
let token = env.DISCORD_TOKEN;
let bot = token ? (await discord('/users/@me', token).catch(() => null))?.dados : null;
if (bot?.id) {
  ok(`Já configurado com o bot "${bot.username}"`);
  if (await confirmar('Trocar de bot?', false)) bot = null;
}
if (!bot?.id) {
  explicar('Se você ainda não criou o bot:');
  explicar('  1. No Developer Portal, clique em "New Application" e dê o nome do bot.');
  explicar('  2. No menu "Bot", clique em "Reset Token" e copie o token.');
  if (await confirmar('Abrir o Developer Portal agora?')) abrir('https://discord.com/developers/applications');
  for (;;) {
    token = await perguntarSegredo('Cole o token do bot (aparece como ****):');
    const resposta = await discord('/users/@me', token).catch(() => null);
    if (resposta?.status === 200) {
      bot = resposta.dados;
      break;
    }
    falha(resposta ? 'O Discord recusou esse token. Confira se copiou inteiro (ou gere outro em "Reset Token").' : 'Não consegui falar com o Discord: confira a internet.');
  }
  ok(`Token certo: o bot é "${bot.username}"`);
}
// o CLIENT_ID (Application ID) sai do próprio token: ninguém precisa copiar
const app = (await discord('/oauth2/applications/@me', token)).dados;
const clientId = app?.id ?? bot.id;
gravarEnv({ DISCORD_TOKEN: token, CLIENT_ID: clientId });
ok('Application ID preenchido sozinho');

// o Client Secret: é o que deixa entrar no painel com o Discord
const paginaOauth = `https://discord.com/developers/applications/${clientId}/oauth2`;
let secret = env.DISCORD_CLIENT_SECRET;
if (secret && (await secretValido(clientId, secret).catch(() => false))) {
  ok('Client Secret (o login do painel)');
} else {
  explicar('Agora o Client Secret: é o que deixa os amigos entrarem no painel com o Discord.');
  explicar('No Developer Portal, em "OAuth2", clique em "Reset Secret" e copie.');
  if (await confirmar('Abrir a página do OAuth2 do seu bot?')) abrir(paginaOauth);
  for (;;) {
    secret = await perguntarSegredo('Cole o Client Secret (aparece como ****):');
    if (await secretValido(clientId, secret).catch(() => false)) break;
    falha('O Discord recusou esse Client Secret. Confira se é do mesmo bot e se copiou inteiro.');
  }
  gravarEnv({ DISCORD_CLIENT_SECRET: secret });
  ok('Client Secret certo');
}

// ---------- 4. o painel: só neste PC, ou pros amigos (ngrok) ----------
titulo('O painel');
const atual = env.PAINEL_URL?.replace(/\/+$/, '');
let painelUrl = atual;
if (atual && !(await confirmar(`O painel abre em ${atual}. Mudar?`, false))) {
  ok(`Painel em ${atual}`);
} else {
  // O padrão é "não": é a parte mais trabalhosa da instalação, e o bot funciona sem ela.
  explicar('O painel (a página da fila) já funciona neste PC. Pros amigos abrirem de OUTRAS casas,');
  explicar('precisa de uma conta grátis no ngrok, e dá um pouco mais de trabalho.');
  explicar('Na dúvida, responda "n": o bot funciona do mesmo jeito, e dá pra ligar isso depois,');
  explicar('rodando este instalador de novo.');
  if (!(await confirmar('Ligar o painel pros amigos agora?', false))) {
    painelUrl = 'http://localhost:3000';
  } else {
    // o programa: instala sozinho, pela Microsoft Store (a versão do winget comum é antiga demais,
    // e o "ngrok update" costuma ser barrado pelo antivírus)
    if (!existePrograma('ngrok', ['version']) && WINDOWS) {
      aviso('O ngrok não está instalado.');
      if (await confirmar('Instalar o ngrok agora (pela Microsoft Store)?')) {
        if (instalarComWinget('9MVS1J51GMK6', 'msstore')) ok('ngrok instalado');
      }
    }
    while (!existePrograma('ngrok', ['version'])) {
      aviso('O ngrok ainda não está instalado.');
      explicar('Instale pela Microsoft Store (o botão está na página que vou abrir). Depois volte aqui.');
      abrir('https://ngrok.com/download');
      if (!(await confirmar('Já instalou? (n = pular o ngrok por enquanto)'))) break;
    }
    if (existePrograma('ngrok', ['version'])) {
      ok('ngrok instalado');
      // a conta (o authtoken fica na configuração do próprio ngrok, não no projeto)
      const temConta = ngrokTemConta();
      if (temConta) ok('ngrok conectado a uma conta');
      if (!temConta || (await confirmar('Conectar o ngrok a outra conta?', false))) {
        explicar('Crie uma conta grátis no ngrok (se não tiver) e copie o "Authtoken" da página que vou abrir.');
        abrir('https://dashboard.ngrok.com/get-started/your-authtoken');
        for (;;) {
          const authtoken = await perguntarSegredo('Cole o Authtoken do ngrok (aparece como ****):');
          // só letras, números e _ (assim nada estranho vai parar no comando)
          if (/^[A-Za-z0-9_]{20,}$/.test(authtoken) &&
            spawnSync('ngrok', ['config', 'add-authtoken', authtoken], { encoding: 'utf8' }).status === 0) break;
          falha('Esse authtoken não parece certo. Copie de novo, inteiro.');
        }
        ok('ngrok conectado à sua conta');
      }
      // o domínio grátis fixo da conta
      explicar('Cada conta do ngrok ganha um domínio grátis, fixo. Ele está na página "Domains".');
      abrir('https://dashboard.ngrok.com/domains');
      for (;;) {
        const resposta = await perguntar('Cole o seu domínio (ex.: nome-nome-nome.ngrok-free.dev):');
        const dominio = resposta.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dominio)) {
          painelUrl = `https://${dominio}`;
          break;
        }
        falha('Isso não parece um domínio. É algo como nome-nome-nome.ngrok-free.dev');
      }
    } else {
      painelUrl = 'http://localhost:3000';
      aviso('Sem o ngrok, o painel só abre neste PC. Rode o instalador de novo depois de instalar.');
    }
  }
  gravarEnv({ PAINEL_URL: painelUrl });
  ok(`Painel em ${painelUrl}`);
}

// o endereço de retorno do login: precisa ser cadastrado na mão (o Discord não deixa fazer por fora)
const retorno = enderecoDeRetorno(painelUrl);
if (copiaUsada && painelUrl === atual) {
  // veio da cópia, com o mesmo painel: já foi cadastrado na instalação anterior
  ok(`Endereço de volta do login: o mesmo de antes, já cadastrado no Discord (${retorno})`);
} else {
  explicar('');
  explicar('Falta cadastrar o endereço de volta do login no Discord (sem isso, o login dá erro):');
  console.log(`   ${cor.negrito(retorno)}${copiar(retorno) ? cor.apagado('  (já copiado: é só colar com Ctrl+V)') : ''}`);
  explicar('Na página que vou abrir: em "Redirects", clique em "Add Redirect", cole, e clique em "Save Changes" no rodapé.');
  abrir(paginaOauth);
  await perguntar('Aperte Enter quando tiver salvo.');
}

// ---------- 5. o bot no servidor ----------
titulo('O bot no seu servidor');
for (;;) {
  const servidores = (await discord('/users/@me/guilds', token)).dados;
  if (Array.isArray(servidores) && servidores.length > 0) {
    ok(`O bot está em: ${servidores.map((g) => g.name).slice(0, 5).join(', ')}`);
    if (await confirmar('Convidar pra mais algum servidor?', false)) {
      abrir(linkDeConvite(clientId));
      await perguntar('Aperte Enter depois de convidar.');
      continue;
    }
    break;
  }
  aviso('O bot ainda não está em nenhum servidor. Vou abrir o convite: escolha o servidor e autorize.');
  abrir(linkDeConvite(clientId));
  if (!(await confirmar('Já convidou? (n = fazer isso depois)'))) {
    explicar(`O link do convite: ${linkDeConvite(clientId)}`);
    break;
  }
}

// ---------- 6. atalho ----------
if (WINDOWS) {
  titulo('Atalho');
  if (await confirmar('Criar o atalho do XIXICA na Área de Trabalho e no Menu Iniciar?')) {
    const atalho = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${RAIZ}scripts/criar-atalho.ps1`], {
      stdio: 'inherit',
    });
    if (atalho.status === 0) ok('Atalho criado');
    else falha('Não consegui criar o atalho. Tente: npm run atalho');
  }
}

// ---------- pronto ----------
console.log(`\n${cor.verde(cor.negrito('Pronto! O XIXICA está instalado.'))}`);
if (copiaUsada) {
  explicar('A cópia das configurações em Documentos já foi usada, e ela tem o token do bot.');
  if (await confirmar('Apagar a cópia?')) {
    rmSync(copiaUsada, { recursive: true, force: true });
    ok('Cópia apagada');
  }
}
if (WINDOWS) {
  // liga pelo ícone perto do relógio, como em todas as outras vezes: o login do YouTube também
  // é feito por ele (o navegador abre sozinho, e o código vem copiado e numa notificação)
  explicar('O XIXICA liga sem janela: o ícone dele aparece perto do relógio (se não aparecer, olhe na setinha ^).');
  if (!temRefreshToken()) {
    explicar('Na primeira vez, o YouTube pede um login: o navegador abre sozinho na página do Google, com o');
    explicar('código já copiado. É só colar (Ctrl+V) e entrar com a conta Google SECUNDÁRIA.');
    explicar('Se perder a página: clique no ícone do XIXICA > "Fazer o login do YouTube".');
  }
  if (await confirmar('Ligar o XIXICA agora?')) {
    if (INTERATIVO) {
      spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', `${RAIZ}scripts/bandeja.ps1`], {
        cwd: RAIZ, detached: true, stdio: 'ignore',
      }).unref();
    }
    ok('Ligando: o ícone aparece perto do relógio em alguns segundos. Pode fechar esta janela.');
  } else {
    explicar('Pra ligar depois: o atalho "XIXICA" (ou dois cliques no XIXICA.bat, que liga numa janela).');
  }
} else {
  explicar('Na primeira vez, o YouTube pede um login (use uma conta Google secundária): o link e o');
  explicar('código aparecem na janela. Depois disso, o login fica salvo sozinho.');
  if (await confirmar('Ligar o XIXICA agora?')) {
    console.log('');
    spawnSync(process.execPath, ['scripts/iniciar.js'], { cwd: RAIZ, stdio: 'inherit' });
  } else {
    explicar('Pra ligar depois: npm run iniciar.');
  }
}
