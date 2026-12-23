// O pacote de suporte: um ZIP na Área de Trabalho com o que alguém precisa pra ajudar a descobrir
// um problema à distância (o resultado do Conferir instalação, os logs e as versões), SEM os
// segredos. No ícone do XIXICA: "Gerar pacote pra suporte" (ou npm run suporte).
// Tira de tudo o que vai no pacote: o token e o Client Secret do bot, a senha do Lavalink, o login
// do YouTube (que o logs/lavalink.log registra no dia do login), o authtoken do ngrok, o domínio do
// ngrok e o nome de usuário do Windows. No fim, confere de novo: se sobrou algum segredo, não gera.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir, release, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { ARQUIVO_YML, PORTATIL, RAIZ, arquivoDoNgrok, cor, lerEnv, pastaDoWindows, versaoDoJava, versaoPortatil } from './comum.js';

const WINDOWS = process.platform === 'win32';
const LINHAS_DE_LOG = 3000; // de cada log, só o fim: é onde está o problema (e o pacote fica pequeno)
const OCULTO = '«oculto»';
// as cores do terminal (ESC[...m), que num arquivo de texto viram lixo
const ESC = String.fromCharCode(27);
const semCores = (texto) => texto.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '');
const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- os segredos ----------

const env = lerEnv();
const segredos = new Set();
// do .env: tudo o que tem cara de segredo pelo nome
for (const [chave, valor] of Object.entries(env)) {
  if (/TOKEN|SECRET|PASSWORD|SENHA|KEY/i.test(chave) && valor.length >= 6) segredos.add(valor);
}
// do application.yml: a senha, o login do YouTube e as chaves do Spotify
const CHAVE_SECRETA_DO_YML = /^(\s*[\w-]*(password|token|secret|clientid|spdc|key)[\w-]*\s*:\s*)(["']?)([^"'\s#]+)\3/i;
const yml = existsSync(ARQUIVO_YML) ? readFileSync(ARQUIVO_YML, 'utf8') : null;
for (const linha of (yml ?? '').split(/\r?\n/)) {
  const achou = linha.match(CHAVE_SECRETA_DO_YML);
  if (achou && achou[4].length >= 6) segredos.add(achou[4]);
}
// da configuração do ngrok: o authtoken
const configNgrok = arquivoDoNgrok();
const authtoken = configNgrok && readFileSync(configNgrok, 'utf8').match(/^\s*authtoken:\s*["']?([^"'\s]+)/m)?.[1];
if (authtoken) segredos.add(authtoken);

// o domínio do ngrok não é segredo, mas é o endereço do painel na internet: melhor não espalhar
const dominio = /^https:\/\/([^/]+)/.exec(env.PAINEL_URL ?? '')?.[1];
const usuario = userInfo().username;

function limpar(texto) {
  let limpo = texto;
  for (const segredo of segredos) limpo = limpo.split(segredo).join(OCULTO);
  if (dominio) limpo = limpo.split(dominio).join('«seu-dominio-do-ngrok»');
  return limpo
    // o que tem formato de segredo, mesmo sem estar no .env (um token antigo num log velho...)
    .replace(/[MNO][\w-]{23,25}\.[\w-]{6}\.[\w-]{27,}/g, OCULTO) // token do Discord
    .replace(/\b1\/\/[\w-]{20,}/g, OCULTO) // refresh token do Google (o login do YouTube)
    .replace(/\bya29\.[\w.-]{20,}/g, OCULTO) // access token do Google
    .replace(/(authorization|authtoken|password|secret|refreshtoken)(["']?\s*[:=]\s*["']?)[\w.\-/+=]{12,}/gi, `$1$2${OCULTO}`)
    // o nome de usuário do Windows, nos caminhos (C:\Users\fulano\...)
    // (com barra simples ou dupla: os logs às vezes trazem os caminhos como C:\\Users\\fulano)
    .replace(new RegExp(`([\\\\/]Users[\\\\/]+)${escapar(usuario)}(?=[\\\\/]|$)`, 'gim'), '$1«usuario»');
}

// ---------- o que vai no pacote ----------

console.log(cor.negrito('\n🐝 Pacote pra suporte'));
console.log(cor.apagado('   Conferindo a instalação (pode levar uns segundos)...'));
const arquivos = {};

const diagnostico = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'diagnostico.js')], { cwd: RAIZ, encoding: 'utf8', timeout: 180000 });
arquivos['conferir-instalacao.txt'] = semCores(`${diagnostico.stdout ?? ''}${diagnostico.stderr ?? ''}`) || '(o Conferir instalação não respondeu)';

// as configurações: os nomes, e o valor só do que não é segredo
const SEGURAS = ['PORT', 'LAVALINK_PORT', 'LAVALINK_HOST'];
const linhasDoEnv = Object.entries(env).map(([chave, valor]) => {
  if (!valor) return `${chave}=(vazio)`;
  if (SEGURAS.includes(chave)) return `${chave}=${valor}`;
  if (chave === 'PAINEL_URL') return `${chave}=${valor.startsWith('https://') ? '(ngrok: domínio oculto)' : valor}`;
  return `${chave}=(preenchido)`;
});
const git = (args) => spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8' }).stdout?.trim();
const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
arquivos['configuracao.txt'] = [
  `XIXICA ${PORTATIL ? `${versaoPortatil()} (versão portátil)` : `${versao} (versão com Git${existsSync(join(RAIZ, '.git')) ? `, commit ${git(['rev-parse', '--short', 'HEAD'])}, ramo ${git(['branch', '--show-current'])}, ${git(['status', '--porcelain'])?.split('\n').filter(Boolean).length ?? 0} arquivo(s) mudado(s) à mão` : ''})`}`,
  `Windows ${release()} · Node ${process.versions.node} · Java ${versaoDoJava() ?? '(não achei)'}`,
  `Gerado em ${new Date().toLocaleString('pt-BR')}`,
  '',
  '----- .env (só os nomes; os valores que são segredo não vêm) -----',
  ...(linhasDoEnv.length ? linhasDoEnv : ['(não existe .env)']),
  '',
  '----- lavalink/application.yml (sem as senhas e os logins) -----',
  yml ? yml.split(/\r?\n/).map((linha) => linha.replace(CHAVE_SECRETA_DO_YML, `$1$3${OCULTO}$3`)).join('\n') : '(não existe)',
].join('\n');

const pastaDeLogs = join(RAIZ, 'logs');
for (const nome of existsSync(pastaDeLogs) ? readdirSync(pastaDeLogs).filter((n) => n.endsWith('.log')) : []) {
  const linhas = readFileSync(join(pastaDeLogs, nome), 'utf8').split(/\r?\n/);
  const corte = linhas.length > LINHAS_DE_LOG ? [`(só as últimas ${LINHAS_DE_LOG} linhas de ${linhas.length})`] : [];
  arquivos[`logs/${nome}`] = [...corte, ...linhas.slice(-LINHAS_DE_LOG)].join('\n');
}

arquivos['LEIA-ME.txt'] = [
  'Pacote de suporte do XIXICA: o que alguém precisa pra ajudar a descobrir um problema.',
  '',
  'Tem: o resultado do "Conferir instalação", as versões, as configurações e os logs.',
  'NÃO tem: o token e o Client Secret do bot, a senha do Lavalink, o login do YouTube,',
  'o authtoken do ngrok, o domínio do ngrok e o seu nome de usuário do Windows',
  `(no lugar deles aparece ${OCULTO}).`,
  '',
  'Os logs têm os nomes das músicas, de quem pediu e dos servidores do bot.',
  '',
].join('\n');

for (const nome of Object.keys(arquivos)) arquivos[nome] = limpar(arquivos[nome]);

// a última conferência: se algum segredo escapou, o pacote não sai
const vazou = [...segredos].some((segredo) => Object.values(arquivos).some((texto) => texto.includes(segredo)));
if (vazou) {
  console.log(`   ${cor.vermelho('✖')} Sobrou um segredo no meio dos arquivos: por segurança, não gerei o pacote.`);
  process.exit(1);
}

// ---------- o ZIP ----------

const agora = new Date();
const carimbo = `${agora.toISOString().slice(0, 10)}-${String(agora.getHours()).padStart(2, '0')}${String(agora.getMinutes()).padStart(2, '0')}`;
// PASTA_DO_PACOTE no ambiente: só pros testes (não criar arquivo na Área de Trabalho de verdade)
const destino = join(process.env.PASTA_DO_PACOTE || pastaDoWindows('Desktop') || homedir(), `XIXICA-suporte-${carimbo}${WINDOWS ? '.zip' : '.tar.gz'}`);
const montagem = mkdtempSync(join(tmpdir(), 'xixica-suporte-'));
try {
  for (const [nome, texto] of Object.entries(arquivos)) {
    mkdirSync(join(montagem, nome, '..'), { recursive: true });
    writeFileSync(join(montagem, nome), texto.replace(/\r?\n/g, WINDOWS ? '\r\n' : '\n'));
  }
  // o tar.exe do Windows faz ZIP (pela extensão, com -a); o de dentro da pasta System32, não um de outro programa
  const tar = WINDOWS ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const zip = spawnSync(tar, WINDOWS ? ['-a', '-c', '-f', destino, '-C', montagem, '.'] : ['-czf', destino, '-C', montagem, '.'], { encoding: 'utf8' });
  if (zip.status !== 0 || !existsSync(destino)) {
    console.log(`   ${cor.vermelho('✖')} Não consegui criar o arquivo (${(zip.stderr || zip.error?.message || '').trim()}).`);
    process.exit(1);
  }
} finally {
  rmSync(montagem, { recursive: true, force: true });
}

console.log(`   ${cor.verde('✔')} Pacote criado na Área de Trabalho:`);
console.log(`     ${cor.negrito(destino)}`);
console.log(cor.apagado('   Mande esse arquivo pra quem vai te ajudar (no Discord, por exemplo).'));
console.log(cor.apagado('   Ele não tem o token, as senhas nem o login do YouTube.'));
// mostra o arquivo no Explorador, já selecionado (é só arrastar pro Discord)
if (WINDOWS && !process.env.PASTA_DO_PACOTE) spawnSync('explorer.exe', [`/select,"${destino}"`], { windowsVerbatimArguments: true });
