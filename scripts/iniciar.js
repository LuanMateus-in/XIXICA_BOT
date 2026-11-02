// Liga o XIXICA inteiro com um comando só (ou dois cliques no XIXICA.bat):
//   1. confere se já não está rodando;
//   2. gera o build do painel, se o código dele mudou;
//   3. liga o Lavalink e espera ele ficar pronto;
//   4. liga o bot;
//   5. liga o túnel do ngrok (o endereço público do painel), se o PAINEL_URL for https.
// Tudo numa janela só. Pra desligar: feche a janela ou aperte Ctrl+C.
// Se o Lavalink, o bot ou o túnel caírem sozinhos, eles são religados.
// Com --bandeja (usado pelo ícone perto do relógio, scripts/bandeja.ps1) roda sem janela:
// quem desliga é a bandeja, mandando "desligar" pela entrada padrão.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
// lê o .env (portas, endereços); o bot lê o mesmo arquivo sozinho
if (!existsSync(RAIZ + '.env')) {
  console.error('\x1b[31m[erro]\x1b[0m Falta o arquivo .env na pasta do projeto.');
  console.error('       Copie o .env.example com o nome .env e preencha os valores (veja o README).');
  process.exit(1);
}
process.loadEnvFile(RAIZ + '.env');
const PASTA_LAVALINK = RAIZ + 'lavalink';
const PASTA_PAINEL = RAIZ + 'painel';
const PASTA_LOGS = RAIZ + 'logs';
const HOST_LAVALINK = process.env.LAVALINK_HOST ?? '127.0.0.1';
const PORTA_LAVALINK = Number(process.env.LAVALINK_PORT ?? 2333);
// o Lavalink roda neste PC (e este script liga ele) ou em outra máquina (já ligado por lá)?
const LAVALINK_LOCAL = ['127.0.0.1', 'localhost'].includes(HOST_LAVALINK);
const PORTA_PAINEL = Number(process.env.PORT ?? 3000);
const PAINEL_URL = process.env.PAINEL_URL ?? `http://localhost:${PORTA_PAINEL}`;
const ESPERA_PARA_RELIGAR = 5000;
const MODO_BANDEJA = process.argv.includes('--bandeja');

const processos = new Map(); // nome -> processo filho
let encerrando = false;
let logGeral = null; // logs/xixica.log: o mesmo que aparece na janela (a bandeja abre ele em "Ver logs")

// ---------- mensagens na janela ----------
const cores = { bot: '\x1b[36m', lavalink: '\x1b[35m', ngrok: '\x1b[34m', xixica: '\x1b[32m', erro: '\x1b[31m', fim: '\x1b[0m' };
function dizer(origem, texto) {
  const cor = cores[origem] ?? '';
  console.log(`${cor}[${origem}]${cores.fim} ${texto}`);
  logGeral?.write(`${new Date().toLocaleTimeString('pt-BR')} [${origem}] ${texto}\n`);
}

// ---------- utilidades ----------
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// alguém já está escutando nesta porta? (ex.: um Lavalink ou um bot esquecido aberto)
function portaEmUso(porta) {
  return new Promise((resolver) => {
    const conexao = connect(porta, '127.0.0.1');
    conexao.once('connect', () => { conexao.destroy(); resolver(true); });
    conexao.once('error', () => resolver(false));
  });
}

// data do arquivo mais novo de uma pasta (pra saber se o código do painel mudou)
function maisNovo(pasta) {
  let maior = 0;
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = `${pasta}/${item.name}`;
    maior = Math.max(maior, item.isDirectory() ? maisNovo(caminho) : statSync(caminho).mtimeMs);
  }
  return maior;
}

// ---------- 2. build do painel ----------
async function prepararPainel() {
  const indice = `${PASTA_PAINEL}/dist/index.html`;
  const desatualizado =
    !existsSync(indice) ||
    maisNovo(`${PASTA_PAINEL}/src`) > statSync(indice).mtimeMs ||
    statSync(`${PASTA_PAINEL}/index.html`).mtimeMs > statSync(indice).mtimeMs;
  if (!desatualizado) return;

  dizer('xixica', 'O código do painel mudou, gerando o build (leva alguns segundos)...');
  const build = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { cwd: PASTA_PAINEL });
  const saida = [];
  build.stdout.on('data', (d) => saida.push(d));
  build.stderr.on('data', (d) => saida.push(d));
  const codigo = await new Promise((r) => build.on('exit', r));
  if (codigo !== 0) {
    dizer('erro', 'O build do painel falhou. O bot vai ligar, mas o painel pode estar desatualizado:');
    console.log(Buffer.concat(saida).toString());
  }
}

// ---------- 3 e 4. ligar e vigiar os processos ----------
// Liga um processo e religa se ele cair sozinho (não durante o desligamento).
// mostrarLinha(linha) decide o que aparece na janela; logArquivo guarda a saída inteira.
// ipc: abre um canal de mensagens com o processo (o bot usa pra receber o "desligar").
function ligar(nome, comando, args, { cwd, mostrarLinha = () => true, logArquivo, aoLigar, seNaoExistir, ipc = false }) {
  const filho = spawn(comando, args, { cwd, stdio: ['ignore', 'pipe', 'pipe', ...(ipc ? ['ipc'] : [])] });
  processos.set(nome, filho);
  // programa não instalado (ex.: ngrok): avisa uma vez e não tenta religar
  filho.on('error', (erro) => {
    if (erro.code !== 'ENOENT') return;
    filho.naoExiste = true;
    dizer('erro', seNaoExistir ?? `Não encontrei o programa "${comando}".`);
  });
  const log = logArquivo ? createWriteStream(logArquivo, { flags: 'w' }) : null;

  for (const fluxo of [filho.stdout, filho.stderr]) {
    createInterface({ input: fluxo }).on('line', (linha) => {
      log?.write(linha + '\n');
      if (mostrarLinha(linha)) dizer(nome, linha);
      aoLigar?.(linha);
    });
  }

  filho.on('close', async (codigo) => {
    processos.delete(nome);
    log?.end();
    if (encerrando || filho.naoExiste) return;
    dizer('erro', `O ${nome} parou (código ${codigo}). Religando em ${ESPERA_PARA_RELIGAR / 1000}s...`);
    await esperar(ESPERA_PARA_RELIGAR);
    if (!encerrando) ligar(nome, comando, args, { cwd, mostrarLinha, logArquivo, aoLigar, seNaoExistir, ipc });
  });
  return filho;
}

// O Lavalink escreve MUITA coisa. Na janela aparece só o que importa; o resto vai pro
// logs/lavalink.log (pra investigar quando algo der errado com o YouTube).
function linhaImportanteDoLavalink(linha) {
  return /ERROR|APPLICATION FAILED|OAUTH INTEGRATION|refresh token|failed:|Lavalink is ready/.test(linha);
}

async function ligarLavalink() {
  if (!LAVALINK_LOCAL) {
    dizer('lavalink', `Usando o Lavalink de ${HOST_LAVALINK}:${PORTA_LAVALINK} (ele precisa já estar ligado por lá).`);
    return;
  }
  if (await portaEmUso(PORTA_LAVALINK)) {
    dizer('lavalink', `Já tem um Lavalink rodando na porta ${PORTA_LAVALINK}: vou usar ele.`);
    return;
  }
  dizer('lavalink', 'Ligando (leva uns 15 segundos)...');
  ligar('lavalink', 'java', ['-jar', 'Lavalink.jar'], {
    cwd: PASTA_LAVALINK,
    mostrarLinha: linhaImportanteDoLavalink,
    logArquivo: `${PASTA_LOGS}/lavalink.log`,
  });
  // espera a porta abrir (= pronto pra receber o bot), por até 1 minuto
  for (let i = 0; i < 120; i++) {
    if (await portaEmUso(PORTA_LAVALINK)) return;
    await esperar(500);
  }
  dizer('erro', 'O Lavalink está demorando pra ligar. Veja o logs/lavalink.log. Ligando o bot mesmo assim...');
}

function ligarBot() {
  ligar('bot', process.execPath, ['--env-file=.env', 'src/index.js'], {
    cwd: RAIZ,
    logArquivo: `${PASTA_LOGS}/bot.log`,
    ipc: true,
    aoLigar: (linha) => {
      if (linha.startsWith('Bot online')) {
        dizer('xixica', `Tudo ligado! Painel: ${PAINEL_URL}`);
        if (!MODO_BANDEJA) dizer('xixica', 'Pra desligar: feche esta janela ou aperte Ctrl+C.');
      }
    },
  });
}

// O túnel do ngrok: dá ao painel o endereço público do PAINEL_URL (os amigos acessam por ele).
// Só liga se o PAINEL_URL for um endereço https (com localhost, o painel é só deste PC).
// O authtoken fica na configuração do próprio ngrok (ngrok config add-authtoken), não aqui.
function ligarTunel() {
  if (!PAINEL_URL.startsWith('https://')) {
    dizer('ngrok', `PAINEL_URL é ${PAINEL_URL}: sem túnel, o painel só abre neste PC.`);
    return;
  }
  ligar('ngrok', 'ngrok', ['http', String(PORTA_PAINEL), `--url=${PAINEL_URL}`, '--log=stdout', '--log-format=logfmt'], {
    cwd: RAIZ,
    logArquivo: `${PASTA_LOGS}/ngrok.log`,
    seNaoExistir: 'O ngrok não está instalado: o painel só vai abrir neste PC (localhost).',
    // na janela: só "túnel no ar" e os erros (o resto vai pro logs/ngrok.log)
    mostrarLinha: () => false,
    aoLigar: (linha) => {
      if (linha.includes('msg="started tunnel"')) dizer('ngrok', `Túnel no ar: ${PAINEL_URL}`);
      // O ngrok escreve cada erro duas vezes: em formato técnico (lvl=eror ...) e legível,
      // uma frase por linha ("ERROR:  ..."). Na janela vai só a legível.
      const frase = linha.match(/^ERROR:\s+(\S.*)/)?.[1];
      if (frase && !/^ERR_NGROK_\d+$/.test(frase)) dizer('erro', `ngrok: ${frase}`);
      // conexão caiu no meio do uso: o ngrok tenta de novo sozinho; avisa no máximo 1x por minuto
      if (linha.includes('msg="failed to reconnect session"') && Date.now() - ultimoAvisoDeQueda > 60000) {
        ultimoAvisoDeQueda = Date.now();
        dizer('erro', 'ngrok: perdi a conexão do túnel, tentando reconectar sozinho...');
      }
    },
  });
}
let ultimoAvisoDeQueda = 0;

// ---------- desligar ----------
// Primeiro o bot (ele avisa no chat e sai das calls, e pra isso o Lavalink ainda precisa
// estar ligado), depois o resto. Com Ctrl+C ou fechando a janela, o aviso chega em todo
// mundo junto (estão na mesma janela); sem janela (bandeja), só por aqui.
async function desligar() {
  if (encerrando) return;
  encerrando = true;
  dizer('xixica', 'Desligando...');
  const bot = processos.get('bot');
  if (bot?.connected) bot.send('desligar');
  // o bot desiste sozinho depois de 4s se algo travar; damos 5s antes de forçar
  for (let i = 0; i < 50 && processos.has('bot'); i++) await esperar(100);
  for (const filho of processos.values()) filho.kill();
  for (let i = 0; i < 30 && processos.size > 0; i++) await esperar(100);
  dizer('xixica', 'Desligado.');
  await new Promise((pronto) => (logGeral ? logGeral.end(pronto) : pronto())); // termina de gravar o log
  process.exit(0);
}
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, desligar);
// Na bandeja: "desligar" chega pela entrada padrão. Se a bandeja fechar de repente (a
// entrada acaba), desliga também, pra nada ficar rodando escondido.
if (MODO_BANDEJA) {
  const entrada = createInterface({ input: process.stdin });
  entrada.on('line', (linha) => { if (linha.trim() === 'desligar') desligar(); });
  entrada.on('close', desligar);
}

// ---------- 1. começar ----------
// Confere a instalação antes de ligar qualquer coisa, e diz o que fazer em vez de quebrar
// com um erro técnico lá na frente. Devolve a lista de problemas (vazia = tudo certo).
function conferirInstalacao() {
  const problemas = [];
  const faltando = ['DISCORD_TOKEN', 'CLIENT_ID', 'LAVALINK_PASSWORD'].filter((nome) => !process.env[nome]);
  if (faltando.length) problemas.push(`Faltam no .env: ${faltando.join(', ')}`);
  if (!existsSync(`${PASTA_PAINEL}/node_modules`)) {
    problemas.push('Faltam as dependências. Rode "npm install" na pasta do projeto.');
  }
  if (LAVALINK_LOCAL && !existsSync(`${PASTA_LAVALINK}/Lavalink.jar`)) {
    problemas.push('Falta o lavalink/Lavalink.jar (download no README, passo do Lavalink).');
  }
  if (LAVALINK_LOCAL && !existsSync(`${PASTA_LAVALINK}/application.yml`)) {
    problemas.push('Falta o lavalink/application.yml. Copie o lavalink/application.example.yml com esse nome e preencha.');
  }
  return problemas;
}
const problemas = conferirInstalacao();
if (problemas.length) {
  for (const problema of problemas) dizer('erro', problema);
  process.exit(1);
}
// não impede de ligar: só o login do painel fica desligado
if (!process.env.DISCORD_CLIENT_SECRET) {
  dizer('erro', 'Sem DISCORD_CLIENT_SECRET no .env: o bot liga, mas ninguém consegue entrar no painel.');
}
if (await portaEmUso(PORTA_PAINEL)) {
  dizer('erro', `O XIXICA já parece estar rodando (a porta ${PORTA_PAINEL} está em uso).`);
  dizer('erro', 'Feche a outra janela do XIXICA antes de abrir esta.');
  dizer('erro', 'Se não houver nenhuma janela aberta, use o "Parar XIXICA" e tente de novo.');
  process.exit(1);
}
mkdirSync(PASTA_LOGS, { recursive: true });
logGeral = createWriteStream(`${PASTA_LOGS}/xixica.log`, { flags: 'w' });
await prepararPainel();
await ligarLavalink();
dizer('bot', 'Ligando...');
ligarBot();
ligarTunel();
