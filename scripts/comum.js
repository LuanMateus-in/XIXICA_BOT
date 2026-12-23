// Peças que os scripts de instalar, ligar, conferir e atualizar usam em comum:
// ler e escrever o .env e o application.yml do Lavalink, baixar o Lavalink, conferir as
// dependências e as versões do Node e do Java.
// Nenhuma função daqui mostra segredos (token, senhas): no máximo diz se estão certos.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = fileURLToPath(new URL('..', import.meta.url));
// ARQUIVO_ENV no ambiente: só pros testes usarem outro arquivo
export const ARQUIVO_ENV = process.env.ARQUIVO_ENV ?? RAIZ + '.env';
export const PASTA_LAVALINK = RAIZ + 'lavalink';
export const ARQUIVO_YML = `${PASTA_LAVALINK}/application.yml`;
export const ARQUIVO_JAR = `${PASTA_LAVALINK}/Lavalink.jar`;
// A versão do Lavalink que o projeto usa (a que foi testada). O instalador e o iniciar.js
// baixam esta quando o Lavalink.jar não existe.
export const VERSAO_LAVALINK = '4.2.2';
export const LINK_LAVALINK = `https://github.com/lavalink-devs/Lavalink/releases/download/${VERSAO_LAVALINK}/Lavalink.jar`;
export const NODE_MINIMO = 22;
export const JAVA_MINIMO = 17;

// ---------- versão portátil ----------
// O ZIP da página de Releases (montado pelo scripts/empacotar.js) já traz tudo dentro da pasta:
// o Node e o Java em runtime/, as dependências e o painel prontos. Quem baixa não instala nada
// no Windows, e o Java ou o Node que já existirem no PC não atrapalham.
// Ele se reconhece pelo portatil.json (que só existe no ZIP), com a versão.
export const PORTATIL = existsSync(RAIZ + 'portatil.json');
export const versaoPortatil = () => (PORTATIL ? JSON.parse(readFileSync(RAIZ + 'portatil.json', 'utf8')).versao : null);
// o projeto no GitHub (é de lá que a versão portátil baixa as atualizações)
export const REPOSITORIO_GITHUB = 'LuanMateus-in/XIXICA_BOT';
// A Release mais nova no GitHub: { versao: '1.2.0', zip: { nome, url, tamanho } | null, notas },
// ou null se não deu pra consultar (sem internet, ou ainda não existe nenhuma Release).
export async function ultimaRelease() {
  try {
    const resposta = await fetch(`https://api.github.com/repos/${REPOSITORIO_GITHUB}/releases/latest`, {
      headers: { 'User-Agent': 'XIXICA', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resposta.ok) return null;
    const release = await resposta.json();
    const zip = release.assets?.find((a) => /^XIXICA-portatil.*\.zip$/.test(a.name));
    return {
      versao: release.tag_name.replace(/^v/, ''),
      zip: zip ? { nome: zip.name, url: zip.browser_download_url, tamanho: zip.size } : null,
      notas: release.body ?? '',
    };
  } catch {
    return null;
  }
}

// a versão a é mais nova que a b? ('1.10.0' > '1.9.2')
export function versaoMaisNova(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

// O Java que roda o Lavalink: o da pasta runtime/ (versão portátil) ou o instalado no PC.
const JAVA_DA_PASTA = `${RAIZ}runtime/java/bin/java.exe`;
export const JAVA = existsSync(JAVA_DA_PASTA) ? JAVA_DA_PASTA : 'java';

// ---------- cores no terminal ----------
export const cor = {
  verde: (t) => `\x1b[32m${t}\x1b[0m`,
  amarelo: (t) => `\x1b[33m${t}\x1b[0m`,
  vermelho: (t) => `\x1b[31m${t}\x1b[0m`,
  ciano: (t) => `\x1b[36m${t}\x1b[0m`,
  negrito: (t) => `\x1b[1m${t}\x1b[0m`,
  apagado: (t) => `\x1b[2m${t}\x1b[0m`,
};

// ---------- .env ----------

// Os valores do .env, sem mexer no process.env (o .env pode nem existir: devolve {}).
// Mesmo formato que o Node lê: CHAVE=valor, uma por linha, # é comentário.
export function lerEnv() {
  if (!existsSync(ARQUIVO_ENV)) return {};
  const valores = {};
  for (const linha of readFileSync(ARQUIVO_ENV, 'utf8').split(/\r?\n/)) {
    const achou = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (achou) valores[achou[1]] = achou[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return valores;
}

// Grava valores no .env, mantendo o resto do arquivo (comentários, outras chaves).
// Chave que já existe (mesmo comentada com "# CHAVE=") é trocada no lugar; senão vai pro fim.
// Se o .env não existir, parte do .env.example (que explica cada campo).
// Valor igual ao que já está lá: nem mexe no arquivo.
export function gravarEnv(valores) {
  const atuais = lerEnv();
  const novos = Object.fromEntries(Object.entries(valores).filter(([chave, valor]) => atuais[chave] !== valor));
  if (Object.keys(novos).length === 0) return;
  let texto = existsSync(ARQUIVO_ENV)
    ? readFileSync(ARQUIVO_ENV, 'utf8')
    : existsSync(RAIZ + '.env.example') ? readFileSync(RAIZ + '.env.example', 'utf8') : '';
  for (const [chave, valor] of Object.entries(novos)) {
    const linha = `${chave}=${valor}`;
    const regra = new RegExp(`^[ \\t]*#?[ \\t]*${chave}[ \\t]*=.*$`, 'm');
    texto = regra.test(texto) ? texto.replace(regra, () => linha) : `${texto.replace(/\s*$/, '')}\n${linha}\n`;
  }
  writeFileSync(ARQUIVO_ENV, texto);
}

// uma senha aleatória (pro Lavalink: só o bot e o Lavalink precisam saber, ninguém digita)
export const gerarSenha = () => randomBytes(18).toString('base64url');

// ---------- application.yml do Lavalink ----------

// a senha que está no application.yml (lavalink.server.password), ou null
export function senhaDoYml() {
  if (!existsSync(ARQUIVO_YML)) return null;
  const achou = readFileSync(ARQUIVO_YML, 'utf8').match(/^\s*password:\s*["']?([^"'\n#]*?)["']?\s*(#.*)?$/m);
  return achou ? achou[1] : null;
}

// troca a senha do application.yml (a primeira linha "password:", que é a do servidor)
export function gravarSenhaNoYml(senha) {
  const texto = readFileSync(ARQUIVO_YML, 'utf8');
  writeFileSync(ARQUIVO_YML, texto.replace(/^(\s*password:\s*).*$/m, (_, inicio) => `${inicio}"${senha}"   # igual ao LAVALINK_PASSWORD do .env`));
}

// Cria o application.yml a partir do modelo, já com a senha.
export function criarYml(senha) {
  writeFileSync(ARQUIVO_YML, readFileSync(`${PASTA_LAVALINK}/application.example.yml`, 'utf8'));
  gravarSenhaNoYml(senha);
}

// ---------- as versões dos plugins (o do YouTube) ----------
// Quando o YouTube muda, o conserto quase sempre é uma versão nova do plugin do YouTube. Ela vem
// no application.example.yml de cada versão do XIXICA, mas o application.yml de quem já instalou
// fica de fora da atualização (tem a senha e o login do YouTube). Por isso, ao ligar, o XIXICA
// troca só as linhas das versões dos plugins pelas do modelo.
// Quem trocou a versão à mão (o README ensina, pra quando o YouTube quebra antes de sair uma
// versão nova do XIXICA) não é desfeito: o XIXICA anota a última versão que ele mesmo pôs
// (dados/plugins-do-lavalink.json) e, se a do application.yml for outra, a escolha é da pessoa.

// - dependency: "grupo:nome:versão"  ->  [linha, início, grupo:nome, nome, versão, resto]
const DEPENDENCIA = /^(\s*-\s*dependency:\s*["']?)([\w.-]+:([\w.-]+)):([\w.-]+)(["']?.*)$/;
const SNAPSHOT = /^(\s*snapshot:\s*)(true|false)\b/;

// { 'grupo:nome': { versao, snapshot: 'true' | 'false' | null } }
function pluginsDoTexto(texto) {
  const plugins = {};
  const linhas = texto.split(/\r?\n/);
  linhas.forEach((linha, i) => {
    const achou = linha.match(DEPENDENCIA);
    if (achou) plugins[achou[2]] = { versao: achou[4], snapshot: linhas[i + 1]?.match(SNAPSHOT)?.[2] ?? null };
  });
  return plugins;
}

// Iguala as versões dos plugins do application.yml (texto) às do modelo. aplicados: a última
// versão que o XIXICA pôs em cada plugin. Devolve o texto novo, o que foi trocado
// ([{ nome, de, para }]), o que ficou porque a pessoa escolheu à mão ([nomes]) e o registro novo.
// Só mexe nos plugins que já estão nos dois (não põe nem tira plugin nenhum).
export function igualarPlugins(yml, modelo, aplicados = {}) {
  const doModelo = pluginsDoTexto(modelo);
  const linhas = yml.split(/\r?\n/);
  const trocados = [];
  const mantidos = [];
  const registro = { ...aplicados };
  for (let i = 0; i < linhas.length; i++) {
    const achou = linhas[i].match(DEPENDENCIA);
    const novo = achou && doModelo[achou[2]];
    if (!novo) continue;
    const [, inicio, completo, nome, versao, resto] = achou;
    if (versao === novo.versao) {
      registro[completo] = versao;
      continue;
    }
    if (registro[completo] && registro[completo] !== versao) {
      mantidos.push(nome);
      continue;
    }
    linhas[i] = `${inicio}${completo}:${novo.versao}${resto}`;
    // a versão e o "snapshot" andam juntos (um commit precisa de true; uma versão 1.x, de false)
    if (novo.snapshot && SNAPSHOT.test(linhas[i + 1] ?? '')) linhas[i + 1] = linhas[i + 1].replace(SNAPSHOT, `$1${novo.snapshot}`);
    registro[completo] = novo.versao;
    trocados.push({ nome, de: versao, para: novo.versao });
  }
  return { texto: linhas.join(yml.includes('\r\n') ? '\r\n' : '\n'), trocados, mantidos, registro };
}

// O mesmo, nos arquivos de verdade. O arquivo do plugin velho (lavalink/plugins/nome-versão.jar)
// é apagado, pra nunca ficarem duas versões do mesmo plugin; o Lavalink baixa a nova ao ligar.
const ARQUIVO_PLUGINS = `${RAIZ}dados/plugins-do-lavalink.json`;
export function atualizarPluginsDoYml() {
  const modelo = `${PASTA_LAVALINK}/application.example.yml`;
  if (!existsSync(ARQUIVO_YML) || !existsSync(modelo)) return { trocados: [], mantidos: [] };
  let aplicados = {};
  try {
    aplicados = JSON.parse(readFileSync(ARQUIVO_PLUGINS, 'utf8'));
  } catch {
    // primeira vez: sem registro, o que está no application.yml conta como do XIXICA
  }
  const yml = readFileSync(ARQUIVO_YML, 'utf8');
  const resultado = igualarPlugins(yml, readFileSync(modelo, 'utf8'), aplicados);
  if (resultado.texto !== yml) writeFileSync(ARQUIVO_YML, resultado.texto);
  for (const { nome, de } of resultado.trocados) rmSync(`${PASTA_LAVALINK}/plugins/${nome}-${de}.jar`, { force: true });
  if (JSON.stringify(resultado.registro) !== JSON.stringify(aplicados)) {
    mkdirSync(dirname(ARQUIVO_PLUGINS), { recursive: true });
    writeFileSync(ARQUIVO_PLUGINS, `${JSON.stringify(resultado.registro, null, 2)}\n`);
  }
  return resultado;
}

// o login do YouTube já foi salvo no application.yml? (a linha refreshToken sem "#")
export function temRefreshToken() {
  return existsSync(ARQUIVO_YML) && /^\s*refreshToken:\s*["']?1\/\//m.test(readFileSync(ARQUIVO_YML, 'utf8'));
}

// Guarda o refresh token do YouTube no application.yml (na linha "refreshToken", tirando o "#").
// Assim o login do YouTube só precisa ser feito uma vez. Devolve true se conseguiu.
export function salvarRefreshToken(token) {
  if (!existsSync(ARQUIVO_YML)) return false;
  const texto = readFileSync(ARQUIVO_YML, 'utf8');
  const regra = /^([ \t]*)#?[ \t]*refreshToken:.*$/m;
  if (!regra.test(texto)) return false;
  writeFileSync(ARQUIVO_YML, texto.replace(regra, (_, recuo) => `${recuo}refreshToken: "${token}"`));
  return true;
}

// O Lavalink escreve o token assim, depois do login:
// "OAUTH INTEGRATION: Token retrieved successfully. Store your refresh token as this can be reused. (1//...)"
// Devolve o token, ou null se a linha não é essa.
export function tokenDaLinha(linha) {
  return linha.match(/refresh token[^(]*\((1\/\/[^)\s]+)\)/i)?.[1] ?? null;
}

// ---------- baixar o Lavalink ----------

// Baixa o Lavalink.jar (uns 100 MB) do GitHub do Lavalink. aoAndar(porcentagem) mostra o progresso.
// Baixa num arquivo .parte e só troca no fim: um download interrompido não deixa um .jar quebrado.
export async function baixarLavalink(aoAndar = () => {}) {
  const resposta = await fetch(LINK_LAVALINK);
  if (!resposta.ok) throw new Error(`o GitHub respondeu ${resposta.status}`);
  const total = Number(resposta.headers.get('content-length')) || 0;
  const parte = `${ARQUIVO_JAR}.parte`;
  const arquivo = createWriteStream(parte);
  let baixado = 0;
  let ultimo = -1;
  try {
    for await (const pedaco of resposta.body) {
      baixado += pedaco.length;
      if (!arquivo.write(pedaco)) await new Promise((r) => arquivo.once('drain', r));
      const porcentagem = total ? Math.floor((baixado / total) * 10) * 10 : -1;
      if (porcentagem !== ultimo) {
        ultimo = porcentagem;
        aoAndar(porcentagem);
      }
    }
    await new Promise((pronto, falhou) => arquivo.end((erro) => (erro ? falhou(erro) : pronto())));
  } catch (erro) {
    arquivo.destroy();
    rmSync(parte, { force: true });
    throw erro;
  }
  renameSync(parte, ARQUIVO_JAR);
}

// ---------- programas instalados ----------

// a versão "grande" do Java que o XIXICA usa (17, 21, 25...), ou null se não tiver Java
export function versaoDoJava() {
  const java = spawnSync(JAVA, ['-version'], { encoding: 'utf8' });
  if (java.error) return null;
  // "openjdk version "21.0.5"" ou, nas antigas, "java version "1.8.0_401"" (= 8)
  const achou = `${java.stderr}${java.stdout}`.match(/version "(\d+)(?:\.(\d+))?/);
  if (!achou) return null;
  return achou[1] === '1' ? Number(achou[2]) : Number(achou[1]);
}

export const versaoDoNode = () => Number(process.versions.node.split('.')[0]);

// Um programa existe no PATH e responde? (ngrok, git, winget). Com o shell do Windows, um
// programa que não existe não dá erro: o cmd responde "não reconhecido" e sai com código 1.
// (O comando vai como um texto só: os argumentos são sempre fixos, escritos aqui no código.)
export function existePrograma(nome, args = ['--version']) {
  const resultado = spawnSync([nome, ...args].join(' '), { encoding: 'utf8', shell: true });
  return !resultado.error && resultado.status === 0;
}

// Onde fica a configuração do ngrok (é onde o authtoken fica guardado). null: sem ngrok ou sem arquivo.
// "ngrok config check" diz onde está: "Valid configuration file at C:\...\ngrok.yml"
// (o caminho pode ter espaços).
export function arquivoDoNgrok() {
  const conferencia = spawnSync('ngrok config check', { encoding: 'utf8', shell: true });
  const arquivo = `${conferencia.stdout}${conferencia.stderr}`.match(/ at (.+\.ya?ml)\s*$/m)?.[1];
  return arquivo && existsSync(arquivo) ? arquivo : null;
}

// O ngrok já está conectado a uma conta (tem authtoken na configuração dele)?
// Só confere se o authtoken existe: não lê nem mostra o valor.
export function ngrokTemConta() {
  const arquivo = arquivoDoNgrok();
  return Boolean(arquivo && /^\s*authtoken:\s*\S+/m.test(readFileSync(arquivo, 'utf8')));
}

// ---------- dependências (npm install) ----------

// O que falta instalar numa pasta com package.json: [nomes dos pacotes que faltam], ou
// ['(desatualizadas)'] se o package-lock.json mudou depois do último npm install (alguém
// atualizou o projeto e não rodou o npm install). [] = tudo em dia.
export function dependenciasFaltando(pasta) {
  const pacote = JSON.parse(readFileSync(`${pasta}/package.json`, 'utf8'));
  const nomes = Object.keys({ ...pacote.dependencies, ...pacote.devDependencies });
  const faltam = nomes.filter((nome) => !existsSync(`${pasta}/node_modules/${nome}/package.json`));
  if (faltam.length) return faltam;
  // o npm grava node_modules/.package-lock.json a cada install: se o lock é mais novo, mudou depois
  const lock = `${pasta}/package-lock.json`;
  const instalado = `${pasta}/node_modules/.package-lock.json`;
  if (existsSync(lock) && existsSync(instalado) && statSync(lock).mtimeMs > statSync(instalado).mtimeMs + 2000) {
    return ['(desatualizadas)'];
  }
  return [];
}

// As dependências do bot e do painel estão em dia? (A versão portátil traz o painel já pronto,
// sem as dependências dele: só as do bot contam.)
export const dependenciasEmDia = () =>
  dependenciasFaltando(RAIZ).length === 0 && (PORTATIL || dependenciasFaltando(`${RAIZ}painel`).length === 0);

// Roda o "npm install" na pasta do projeto (instala o bot e, pelo postinstall, o painel).
// aoEscrever(linha) recebe a saída. Devolve true se deu certo.
export function rodarNpmInstall(aoEscrever = () => {}) {
  return new Promise((pronto) => {
    // shell: no Windows o npm é um .cmd, que o Node só roda por um shell
    const npm = spawn('npm install --no-fund --no-audit', { cwd: RAIZ, shell: true });
    for (const fluxo of [npm.stdout, npm.stderr]) {
      fluxo.setEncoding('utf8');
      fluxo.on('data', (texto) => texto.split(/\r?\n/).filter(Boolean).forEach(aoEscrever));
    }
    npm.on('error', () => pronto(false));
    npm.on('close', (codigo) => pronto(codigo === 0));
  });
}

// ---------- Discord ----------

// Uma chamada à API do Discord com o token do bot. Devolve { status, dados }.
export async function discord(caminho, token, opcoes = {}) {
  const resposta = await fetch(`https://discord.com/api/v10${caminho}`, {
    ...opcoes,
    headers: { Authorization: `Bot ${token}`, ...opcoes.headers },
    signal: AbortSignal.timeout(10000),
  });
  let dados = null;
  try {
    dados = await resposta.json();
  } catch {
    /* sem corpo */
  }
  return { status: resposta.status, dados };
}

// O Client Secret está certo? Pede um token de teste ("client credentials") ao Discord.
export async function secretValido(clientId, secret) {
  const resposta = await fetch('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=identify',
    signal: AbortSignal.timeout(10000),
  });
  return resposta.ok;
}

// as permissões que o bot pede ao ser convidado: ver canais, mandar mensagens, conectar e falar
export const PERMISSOES = '3148800';
export const linkDeConvite = (clientId) =>
  `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot+applications.commands&permissions=${PERMISSOES}`;

// o endereço que precisa estar cadastrado em OAuth2 > Redirects no Developer Portal
export const enderecoDeRetorno = (painelUrl) => `${painelUrl.replace(/\/+$/, '')}/auth/callback`;

// ---------- a cópia das configurações (desinstalar e instalar de novo) ----------

// as pastas do Windows (Área de Trabalho, Menu Iniciar, Documentos), onde quer que estejam (OneDrive...)
export function pastaDoWindows(nome) {
  if (process.platform !== 'win32') return null;
  const resultado = spawnSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetFolderPath('${nome}')`], { encoding: 'utf8' });
  return resultado.stdout?.trim() || null;
}

// O que o desinstalador guarda, pra instalar de novo sem refazer o bot: as configurações, o login
// do YouTube, o histórico e os temas.
export const ITENS_DA_COPIA = ['.env', 'lavalink/application.yml', 'dados', 'temas'];
// a cópia fica em Documentos (ou na pasta do usuário), numa pasta XIXICA-backup-AAAA-MM-DD
export const lugaresDaCopia = () => [...new Set([pastaDoWindows('MyDocuments'), homedir()].filter(Boolean))];
export const NOME_DA_COPIA = /^XIXICA-backup-(\d{4})-(\d{2})-(\d{2})(-\d+)?$/;

// As cópias guardadas pelo desinstalador (as que têm o .env), da mais nova pra mais velha:
// [{ pasta, data: 'DD/MM/AAAA' }].
export function copiasGuardadas() {
  const copias = [];
  for (const lugar of lugaresDaCopia()) {
    let nomes = [];
    try { nomes = readdirSync(lugar); } catch { continue; }
    for (const nome of nomes) {
      const data = nome.match(NOME_DA_COPIA);
      const pasta = join(lugar, nome);
      if (data && existsSync(join(pasta, '.env'))) copias.push({ pasta, data: `${data[3]}/${data[2]}/${data[1]}`, quando: statSync(pasta).mtimeMs });
    }
  }
  return copias.sort((a, b) => b.quando - a.quando).map(({ pasta, data }) => ({ pasta, data }));
}
