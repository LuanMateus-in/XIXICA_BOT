// Liga o XIXICA inteiro com um comando só (ou dois cliques no XIXICA.bat):
//   1. confere a instalação e conserta o que dá sozinho (dependências, Lavalink, senha), e
//      confere se já não está rodando;
//   2. gera o build do painel, se o código dele mudou;
//   3. liga o Lavalink e espera ele ficar pronto;
//   4. liga o bot;
//   5. liga o túnel do ngrok (o endereço público do painel), se o PAINEL_URL for https.
// Tudo numa janela só. Pra desligar: feche a janela ou aperte Ctrl+C.
// Se o Lavalink, o bot ou o túnel caírem sozinhos, eles são religados.
// Com --bandeja (usado pelo ícone perto do relógio, scripts/bandeja.ps1) roda sem janela:
// quem desliga é a bandeja, mandando "desligar" pela entrada padrão.
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import {
  ARQUIVO_JAR, ARQUIVO_YML, JAVA, PORTATIL, RAIZ, VERSAO_LAVALINK, atualizarPluginsDoYml, baixarLavalink, criarYml, dependenciasEmDia, gerarSenha,
  gravarEnv, gravarSenhaNoYml, rodarNpmInstall, salvarRefreshToken, senhaDoYml, tokenDaLinha, ultimaRelease, versaoMaisNova,
  versaoPortatil,
} from './comum.js';

// lê o .env (portas, endereços); o bot lê o mesmo arquivo sozinho
if (!existsSync(RAIZ + '.env')) {
  console.error('\x1b[31m[erro]\x1b[0m Falta o arquivo .env na pasta do projeto: o XIXICA ainda não foi configurado.');
  console.error('       Dê dois cliques no "Instalar XIXICA.bat" (ou rode npm run instalar): ele pergunta o que precisa.');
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
const cores = {
  bot: '\x1b[36m', lavalink: '\x1b[35m', ngrok: '\x1b[34m', xixica: '\x1b[32m', erro: '\x1b[31m',
  youtube: '\x1b[33m', novidade: '\x1b[33m', fim: '\x1b[0m',
};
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
  // a versão portátil traz o painel pronto (e nem tem o código dele pra gerar de novo)
  if (PORTATIL) return;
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
    // o motivo inteiro vai pro log (a bandeja não mostra a janela); na janela, as últimas linhas
    const motivo = Buffer.concat(saida).toString();
    logGeral?.write(motivo + '\n');
    console.log(motivo.split(/\r?\n/).slice(-15).join('\n'));
    dizer('erro', existsSync(indice)
      ? 'O build do painel falhou: o painel vai abrir na versão anterior. Rode npm run diagnostico pra ver o motivo.'
      : 'O build do painel falhou e não há versão anterior: o painel não vai abrir. Rode npm run diagnostico pra ver o motivo.');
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
// (As linhas do login do YouTube não aparecem como vêm: o código ganha um destaque próprio, e
// o refresh token é salvo sozinho. Ver loginDoYoutube.)
function linhaImportanteDoLavalink(linha) {
  if (tokenDaLinha(linha) || codigoDoLogin(linha)) return false;
  return /ERROR|APPLICATION FAILED|OAUTH INTEGRATION|refresh token|failed:|Lavalink is ready/.test(linha);
}

// Na primeira vez, o Lavalink pede o login do YouTube assim (no meio de dezenas de linhas em inglês):
// "OAUTH INTEGRATION: To give youtube-source access to your account, go to https://www.google.com/device and enter code ABC-DEF-GHI"
// Devolve { endereco, codigo }, ou null se a linha não é essa.
function codigoDoLogin(linha) {
  const achou = linha.match(/go to (https?:\/\/\S+) and enter code (\S+)/i);
  return achou ? { endereco: achou[1], codigo: achou[2] } : null;
}

// abre um endereço no navegador padrão
function abrirNoNavegador(endereco) {
  const [comando, args] = process.platform === 'win32'
    ? ['rundll32', ['url.dll,FileProtocolHandler', endereco]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [endereco]];
  spawn(comando, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

// O login do YouTube, nas duas pontas:
// - o pedido: em vez da linha perdida no meio do texto, um destaque em português, o navegador
//   aberto na página certa e o código já copiado (é só colar). Na bandeja, vira uma notificação
//   (ela reconhece a linha "[youtube] Código:");
// - a resposta: depois do login, o Lavalink escreve o "refresh token". Salvando ele no
//   application.yml, o login vale pras próximas vezes (antes, era preciso copiar e colar na mão).
let jaPediuOLogin = false;
function loginDoYoutube(linha) {
  const pedido = codigoDoLogin(linha);
  if (pedido && !jaPediuOLogin) {
    jaPediuOLogin = true;
    const copiado = process.platform === 'win32' && spawnSync('clip', { input: pedido.codigo }).status === 0;
    abrirNoNavegador(pedido.endereco);
    dizer('youtube', '==============================================================');
    dizer('youtube', 'FALTA UM PASSO: o YouTube precisa de um login (só desta vez).');
    dizer('youtube', `1. Abri no navegador a página ${pedido.endereco}`);
    dizer('youtube', `2. Digite este código${copiado ? ' (já está copiado: é só colar com Ctrl+V)' : ''}:`);
    dizer('youtube', `Código: ${pedido.codigo}`);
    dizer('youtube', '3. Entre com a conta Google SECUNDÁRIA (não use a sua conta principal).');
    dizer('youtube', 'Pronto: o XIXICA guarda o login sozinho e não pede mais.');
    dizer('youtube', '==============================================================');
    return;
  }
  const token = tokenDaLinha(linha);
  if (!token) return;
  if (salvarRefreshToken(token)) {
    dizer('lavalink', 'Login do YouTube feito e salvo: não vai precisar logar de novo.');
  } else {
    dizer('erro', 'O YouTube devolveu o login, mas não achei a linha "refreshToken" no lavalink/application.yml pra salvar. O token está no logs/lavalink.log.');
  }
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
  ligar('lavalink', JAVA, ['-jar', 'Lavalink.jar'], {
    cwd: PASTA_LAVALINK,
    mostrarLinha: linhaImportanteDoLavalink,
    logArquivo: `${PASTA_LOGS}/lavalink.log`,
    aoLigar: loginDoYoutube,
    seNaoExistir: 'O Java não está instalado (o Lavalink precisa dele). Rode o "Instalar XIXICA.bat": ele instala.',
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
        // o próximo passo: sem isto, muita gente fica olhando a janela sem saber o que fazer
        dizer('xixica', 'Agora: entre numa call no Discord e digite /tocar e o nome de uma música.');
        dizer('xixica', '(Se o /tocar ainda não aparecer no Discord, espere uns minutos e abra o Discord de novo.)');
        if (!MODO_BANDEJA) dizer('xixica', 'Pra desligar: feche esta janela ou aperte Ctrl+C.');
        // daqui a pouco (depois da notificação do "ligado"), confere se tem versão nova
        setTimeout(avisarSeTemVersaoNova, 15000).unref();
      }
    },
  });
}

// Tem uma versão nova no GitHub? Avisa (na bandeja, vira uma notificação: ela reconhece a
// linha "[novidade]"). Compara com a versão desta pasta: a da versão portátil, ou a do
// package.json. Sem internet ou sem nenhuma versão publicada: não diz nada.
async function avisarSeTemVersaoNova() {
  const atual = versaoPortatil() ?? JSON.parse(readFileSync(RAIZ + 'package.json', 'utf8')).version;
  const release = await ultimaRelease();
  if (!release || !versaoMaisNova(release.versao, atual)) return;
  dizer('novidade', `Tem uma versão nova do XIXICA (${release.versao}). Pra atualizar: no ícone perto do relógio, "Atualizar o XIXICA" (ou dois cliques no "Atualizar XIXICA.bat").`);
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
// Antes de ligar: conserta sozinho o que não precisa de ninguém pra decidir. É o que mais dava
// errado em instalações novas e depois de atualizar o projeto.
async function consertarInstalacao() {
  // a senha do Lavalink: ninguém precisa digitar, só o bot e o Lavalink usam
  if (!process.env.LAVALINK_PASSWORD) {
    process.env.LAVALINK_PASSWORD = gerarSenha();
    gravarEnv({ LAVALINK_PASSWORD: process.env.LAVALINK_PASSWORD });
    dizer('xixica', 'Criei uma senha pro Lavalink no .env.');
  }

  // dependências faltando ou desatualizadas (ex.: atualizou o projeto e não rodou o npm install)
  // (a versão portátil já traz tudo: se falta algo, o ZIP veio incompleto)
  if (!dependenciasEmDia() && PORTATIL) {
    dizer('erro', 'Faltam arquivos do XIXICA nesta pasta. Baixe o ZIP de novo na página de Releases e descompacte por cima (o .env e os dados ficam).');
    return false;
  }
  if (!dependenciasEmDia()) {
    dizer('xixica', 'Instalando as dependências que faltam (npm install, leva um minuto)...');
    const deuCerto = await rodarNpmInstall((linha) => logGeral?.write(linha + '\n'));
    if (!deuCerto || !dependenciasEmDia()) {
      dizer('erro', 'O npm install falhou (o motivo está no logs/xixica.log). Rode npm install na pasta do projeto pra ver o erro.');
      return false;
    }
    dizer('xixica', 'Dependências instaladas.');
  }

  if (!LAVALINK_LOCAL) return true;
  if (!existsSync(ARQUIVO_JAR)) {
    dizer('lavalink', `Baixando o Lavalink ${VERSAO_LAVALINK} (uns 100 MB, só desta vez)...`);
    try {
      await baixarLavalink((porcentagem) => porcentagem >= 0 && porcentagem % 25 === 0 && dizer('lavalink', `${porcentagem}%`));
    } catch (erro) {
      dizer('erro', `Não consegui baixar o Lavalink (${erro.message}). Confira a internet e tente de novo.`);
      return false;
    }
  }
  if (!existsSync(ARQUIVO_YML)) {
    criarYml(process.env.LAVALINK_PASSWORD);
    dizer('lavalink', 'Criei o lavalink/application.yml.');
  } else if (senhaDoYml() !== process.env.LAVALINK_PASSWORD) {
    // senhas diferentes nos dois arquivos: o bot não conectaria. Vale a do .env.
    gravarSenhaNoYml(process.env.LAVALINK_PASSWORD);
    dizer('lavalink', 'A senha do lavalink/application.yml estava diferente da do .env: igualei as duas.');
  }
  // a versão nova do plugin do YouTube que veio com uma atualização do XIXICA (ver atualizarPluginsDoYml)
  const curta = (versao) => (versao.length > 12 ? versao.slice(0, 7) : versao); // as de commit são enormes
  const plugins = atualizarPluginsDoYml();
  for (const { nome, de, para } of plugins.trocados) {
    dizer('lavalink', `Atualizei o ${nome} (${curta(de)} → ${curta(para)}): é a versão que veio com esta versão do XIXICA.`);
  }
  for (const nome of plugins.mantidos) {
    dizer('lavalink', `O ${nome} está numa versão que você escolheu à mão no lavalink/application.yml: deixei como está.`);
  }
  return true;
}

// Confere o que não dá pra consertar sozinho, e diz o que fazer em vez de quebrar com um
// erro técnico lá na frente. Devolve a lista de problemas (vazia = tudo certo).
function conferirInstalacao() {
  const problemas = [];
  const faltando = ['DISCORD_TOKEN', 'CLIENT_ID'].filter((nome) => !process.env[nome]);
  if (faltando.length) {
    problemas.push(`Faltam no .env: ${faltando.join(', ')}. Rode o "Instalar XIXICA.bat" pra preencher.`);
  }
  return problemas;
}
// Primeiro: já está rodando? (antes de abrir o log, que é o mesmo arquivo do XIXICA que já
// está ligado, e antes de mexer em qualquer coisa da instalação)
if (await portaEmUso(PORTA_PAINEL)) {
  dizer('erro', `O XIXICA já parece estar rodando (a porta ${PORTA_PAINEL} está em uso).`);
  dizer('erro', 'Feche a outra janela do XIXICA antes de abrir esta.');
  dizer('erro', 'Se não houver nenhuma janela aberta, use o "Parar XIXICA" e tente de novo.');
  process.exit(1);
}
mkdirSync(PASTA_LOGS, { recursive: true });
logGeral = createWriteStream(`${PASTA_LOGS}/xixica.log`, { flags: 'w' });
// sai depois de terminar de gravar o log (a bandeja manda clicar no aviso pra ver o log)
async function sairComErro() {
  await new Promise((pronto) => logGeral.end(pronto));
  process.exit(1);
}
if (!(await consertarInstalacao())) await sairComErro();
const problemas = conferirInstalacao();
if (problemas.length) {
  for (const problema of problemas) dizer('erro', problema);
  await sairComErro();
}
// não impede de ligar: só o login do painel fica desligado
if (!process.env.DISCORD_CLIENT_SECRET) {
  dizer('erro', 'Sem DISCORD_CLIENT_SECRET no .env: o bot liga, mas ninguém consegue entrar no painel.');
}
await prepararPainel();
await ligarLavalink();
dizer('bot', 'Ligando...');
ligarBot();
ligarTunel();
