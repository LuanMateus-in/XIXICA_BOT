// Monta a versão portátil do XIXICA, o ZIP da página de Releases: npm run empacotar
// Quem roda normalmente é o GitHub Actions (num Windows), quando uma versão é marcada com uma
// tag (ex.: v1.2.0). Também dá pra rodar à mão neste PC, pra testar.
// Resultado: pacote/XIXICA-portatil.zip (sempre com esse nome, sem a versão: assim o link
// ".../releases/latest/download/XIXICA-portatil.zip" do README baixa sempre a mais nova), com uma
// pasta XIXICA/ dentro, que tem:
//   - os arquivos do projeto que o bot usa (sem os testes e sem o código-fonte do painel);
//   - node_modules/ só com as dependências do bot (npm ci --omit=dev);
//   - painel/dist/: o painel já gerado;
//   - runtime/node/ e runtime/java/: o Node (a mesma versão que montou o ZIP) e o Java 21
//     (Temurin JRE), os dois de Windows. Quem baixa não instala nada;
//   - portatil.json, com a versão: é por ele que o projeto sabe que é a versão portátil.
// O Lavalink.jar (100 MB) fica de fora: o XIXICA baixa sozinho na primeira vez que liga, e assim
// o ZIP (e cada atualização) fica com metade do tamanho.
// Só roda no Windows: o Node e o Java de dentro são os de Windows, e é o tar do Windows que
// monta e abre o ZIP.
import { spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { RAIZ } from './comum.js';

if (process.platform !== 'win32') {
  console.error('A versão portátil é de Windows: rode isto num Windows (o GitHub Actions usa um).');
  process.exit(1);
}

const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
// No GitHub Actions, a tag que disparou (ex.: v1.2.0) tem que ser a versão do package.json:
// senão o ZIP sairia com uma versão e a Release com outra (e o atualizador se perderia).
const tag = process.env.GITHUB_REF_NAME;
if (tag?.startsWith('v') && tag !== `v${versao}`) {
  console.error(`A tag ${tag} não bate com a versão do package.json (${versao}). Mude o package.json e marque de novo.`);
  process.exit(1);
}

const PACOTE = join(RAIZ, 'pacote');
const MONTAGEM = join(PACOTE, 'montagem');
const DESTINO = join(MONTAGEM, 'XIXICA');
// os downloads (Node e Java) ficam guardados aqui entre uma montagem e outra, neste PC
const DOWNLOADS = join(PACOTE, 'downloads');
const ZIP = join(PACOTE, 'XIXICA-portatil.zip');
// o tar do Windows (o do Git Bash, se estiver antes no PATH, não abre ZIP)
const TAR = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');

const passo = (texto) => console.log(`\n== ${texto}`);

function rodar(comando, args, opcoes = {}) {
  const resultado = spawnSync(comando, args, { stdio: 'inherit', ...opcoes });
  if (resultado.status !== 0) throw new Error(`falhou: ${comando} ${args.join(' ')}`);
}

// baixa um arquivo (se ainda não foi baixado antes)
async function baixar(url, destino) {
  if (existsSync(destino)) {
    console.log(`   (já baixado: ${destino})`);
    return;
  }
  mkdirSync(dirname(destino), { recursive: true });
  console.log(`   baixando ${url}`);
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`${url} respondeu ${resposta.status}`);
  const arquivo = createWriteStream(`${destino}.parte`);
  for await (const pedaco of resposta.body) {
    if (!arquivo.write(pedaco)) await new Promise((r) => arquivo.once('drain', r));
  }
  await new Promise((pronto, falhou) => arquivo.end((erro) => (erro ? falhou(erro) : pronto())));
  renameSync(`${destino}.parte`, destino);
}

// Abre um ZIP que tem uma pasta só dentro (como o do Node e o do Java) e põe essa pasta em destino.
function extrairPasta(zip, destino) {
  const temporaria = join(MONTAGEM, '_extraindo');
  rmSync(temporaria, { recursive: true, force: true });
  mkdirSync(temporaria, { recursive: true });
  rodar(TAR, ['-xf', zip, '-C', temporaria]);
  const [pasta, ...outras] = readdirSync(temporaria);
  if (!pasta || outras.length) throw new Error(`esperava uma pasta só dentro de ${zip}`);
  mkdirSync(dirname(destino), { recursive: true });
  renameSync(join(temporaria, pasta), destino);
  rmSync(temporaria, { recursive: true, force: true });
}

console.log(`Montando o XIXICA portátil ${versao}`);
rmSync(MONTAGEM, { recursive: true, force: true });
rmSync(ZIP, { force: true });
mkdirSync(DESTINO, { recursive: true });

// ---------- 1. os arquivos do projeto ----------
passo('Arquivos do projeto');
// os do git, mais os novos ainda não commitados (os ignorados pelo .gitignore ficam de fora:
// .env, dados/, temas/...). O painel entra já gerado (passo 3), sem o código-fonte.
const FORA = [/^testes\//, /^\.github\//, /^painel\//, /^docs\/imagens\//, /^\.gitignore$/];
const arquivos = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: RAIZ, encoding: 'utf8' })
  .stdout.split('\n')
  .filter(Boolean)
  .filter((arquivo) => !FORA.some((regra) => regra.test(arquivo)) && existsSync(join(RAIZ, arquivo)));
for (const arquivo of arquivos) {
  mkdirSync(dirname(join(DESTINO, arquivo)), { recursive: true });
  cpSync(join(RAIZ, arquivo), join(DESTINO, arquivo));
}
console.log(`   ${arquivos.length} arquivos`);

// ---------- 2. as dependências do bot ----------
passo('Dependências do bot (npm ci --omit=dev)');
// --ignore-scripts: sem o postinstall (que instalaria as dependências do painel)
rodar('npm ci --omit=dev --ignore-scripts --no-audit --no-fund', [], { cwd: DESTINO, shell: true });

// ---------- 3. o painel ----------
passo('Painel');
rodar(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', join(DESTINO, 'painel', 'dist'), '--emptyOutDir'], {
  cwd: join(RAIZ, 'painel'),
});

// ---------- 4. o Node ----------
passo(`Node ${process.version}`);
const nomeDoNode = `node-${process.version}-win-x64`;
await baixar(`https://nodejs.org/dist/${process.version}/${nomeDoNode}.zip`, join(DOWNLOADS, `${nomeDoNode}.zip`));
extrairPasta(join(DOWNLOADS, `${nomeDoNode}.zip`), join(DESTINO, 'runtime', 'node'));
// o npm (e o npx e o corepack) vêm junto no ZIP do Node, mas a versão portátil nunca usa
for (const item of readdirSync(join(DESTINO, 'runtime', 'node'))) {
  if (item === 'node_modules' || /^(npm|npx|corepack)/.test(item)) {
    rmSync(join(DESTINO, 'runtime', 'node', item), { recursive: true, force: true });
  }
}

// ---------- 5. o Java ----------
passo('Java 21 (Temurin JRE)');
// a última versão do Java 21 pra Windows, direto da Adoptium (a mesma do "winget ... Temurin.21.JRE")
await baixar('https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre/hotspot/normal/eclipse', join(DOWNLOADS, 'temurin-21-jre.zip'));
extrairPasta(join(DOWNLOADS, 'temurin-21-jre.zip'), join(DESTINO, 'runtime', 'java'));

// ---------- 6. a marca da versão portátil ----------
writeFileSync(join(DESTINO, 'portatil.json'), `${JSON.stringify({ versao, montadoEm: new Date().toISOString() }, null, 2)}\n`);

// ---------- 7. o ZIP ----------
passo('ZIP');
// -a: o formato sai da extensão (.zip)
rodar(TAR, ['-a', '-c', '-f', ZIP, '-C', MONTAGEM, 'XIXICA']);
rmSync(MONTAGEM, { recursive: true, force: true });
console.log(`\nPronto: ${ZIP} (${Math.round(statSync(ZIP).size / 1e6)} MB)`);
