// Atualiza o XIXICA pra última versão do GitHub: dois cliques no "Atualizar XIXICA.bat" (ou
// npm run atualizar).
// Conserta sozinho os jeitos "errados" de ter a pasta, que travavam o git pull:
//   - baixada em ZIP (sem git): liga a pasta ao GitHub;
//   - no ramo errado (ex.: "master"), ou sem saber de onde puxar ("no tracking information");
//   - criada com git init + arquivos copiados (sem histórico em comum com o GitHub).
// O que é de quem hospeda nunca é tocado: .env, dados/, temas/, logs/ e o lavalink/ (Lavalink.jar
// e application.yml) ficam fora do git.
// Mudanças feitas à mão nos arquivos do projeto: só são substituídas se a pessoa confirmar, e
// antes ficam guardadas num backup do git (dá pra recuperar).
// A versão portátil (o ZIP da página de Releases) não usa o Git: ela baixa o ZIP novo (ver
// atualizar-portatil.js).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { createInterface } from 'node:readline/promises';
import { atualizarPeloZip } from './atualizar-portatil.js';
import { PORTATIL, RAIZ, cor, dependenciasEmDia, existePrograma, lerEnv, rodarNpmInstall } from './comum.js';

const WINDOWS = process.platform === 'win32';
// o endereço do projeto no GitHub (o do package.json; versões antigas não tinham, daí a reserva)
const REPOSITORIO =
  JSON.parse(readFileSync(`${RAIZ}package.json`, 'utf8')).repository?.url ?? 'https://github.com/LuanMateus-in/XIXICA_BOT.git';
const RAMO = 'main';

const ok = (texto) => console.log(`   ${cor.verde('✔')} ${texto}`);
const aviso = (texto) => console.log(`   ${cor.amarelo('!')} ${texto}`);
const falha = (texto) => console.log(`   ${cor.vermelho('✖')} ${texto}`);
const explicar = (texto) => console.log(cor.apagado(`   ${texto}`));

async function perguntar(pergunta) {
  if (!process.stdin.isTTY) return '';
  const leitor = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = await leitor.question(`   ${pergunta} `);
  leitor.close();
  return resposta.trim();
}
async function confirmar(pergunta, padrao = true) {
  const resposta = (await perguntar(`${pergunta} ${padrao ? '(S/n)' : '(s/N)'}`)).toLowerCase();
  return resposta ? resposta.startsWith('s') : padrao;
}

// roda o git nesta pasta. mostrar: a saída aparece na tela (fetch: pode pedir login no GitHub)
function git(args, { mostrar = false } = {}) {
  const resultado = spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', stdio: mostrar ? 'inherit' : 'pipe' });
  return { ok: resultado.status === 0, saida: (resultado.stdout ?? '').trim(), erro: (resultado.stderr ?? '').trim() };
}

function sair(codigo) {
  process.exitCode = codigo;
  throw new Error('fim'); // cai no catch do fim, que só encerra
}

const portaEmUso = (porta) =>
  new Promise((resolver) => {
    const conexao = connect(porta, '127.0.0.1');
    conexao.once('connect', () => { conexao.destroy(); resolver(true); });
    conexao.once('error', () => resolver(false));
  });

try {
  console.log(cor.negrito('\n🐝 Atualizar o XIXICA'));

  // ---------- o XIXICA precisa estar desligado ----------
  // (atualizar com ele ligado deixaria o bot rodando o código velho e o painel misturado)
  const porta = Number(lerEnv().PORT || 3000);
  // aberto pelo ícone da bandeja, o XIXICA está desligando agora mesmo: espera até 20s
  for (let i = 0; i < 40 && (await portaEmUso(porta)); i++) {
    if (i === 0) explicar('Esperando o XIXICA desligar...');
    await new Promise((r) => setTimeout(r, 500));
  }
  while (await portaEmUso(porta)) {
    aviso('O XIXICA está ligado. Desligue antes de atualizar: no ícone perto do relógio, "Desligar e fechar" (ou feche a janela dele).');
    if (!process.stdin.isTTY || !(await confirmar('Já desligou?'))) sair(1);
  }

  if (PORTATIL) {
    // ---------- versão portátil: o ZIP novo da página de Releases ----------
    if (!(await atualizarPeloZip({ ok, aviso, falha, explicar }))) sair(1);
  } else {
    // ---------- o git ----------
    if (!existePrograma('git')) {
      aviso('O Git não está instalado: é com ele que as atualizações chegam.');
      if (WINDOWS && (await confirmar('Instalar o Git agora?'))) {
        spawnSync('winget', ['install', '--id', 'Git.Git', '--exact', '--accept-source-agreements', '--accept-package-agreements'], { stdio: 'inherit' });
        // o Windows só atualiza o PATH nas próximas janelas: nesta, usa o caminho de onde ele instala
        process.env.PATH = `${process.env.ProgramFiles}\\Git\\cmd;${process.env.PATH}`;
      }
      if (!existePrograma('git')) {
        falha('Sem o Git não dá pra atualizar. Instale em https://git-scm.com e rode de novo.');
        sair(1);
      }
    }

    // a pasta veio em ZIP: liga ela ao GitHub (os arquivos do projeto são trocados pelos de lá)
    const veioDeZip = !existsSync(`${RAIZ}.git`);
    if (veioDeZip) {
      aviso('Esta pasta não está ligada ao GitHub (foi baixada em ZIP?).');
      explicar('Vou ligar ela ao GitHub. Os arquivos do projeto ficam iguais aos de lá;');
      explicar('o seu .env, dados, temas, logs e o Lavalink não são tocados.');
      if (!(await confirmar('Continuar?'))) sair(1);
      git(['init', '--quiet']);
    }
    // sem o "origin" (o endereço do GitHub), o git não sabe de onde puxar
    if (!git(['remote', 'get-url', 'origin']).ok) git(['remote', 'add', 'origin', REPOSITORIO]);

    console.log('');
    explicar('Buscando as novidades no GitHub...');
    if (!git(['fetch', 'origin', RAMO], { mostrar: true }).ok) {
      falha('Não consegui baixar do GitHub.');
      explicar('Confira a internet. Se a mensagem acima falar em "not found" ou "authentication", o');
      explicar('repositório pode estar privado: aí a sua conta do GitHub precisa ter acesso a ele.');
      explicar('  1. Peça pra quem mantém o projeto te adicionar (GitHub > Settings > Collaborators).');
      explicar('  2. Aceite o convite que chega no seu e-mail.');
      explicar('  3. Rode isto de novo: o Git abre uma janela pra você entrar com a sua conta do GitHub.');
      sair(1);
    }
    const remoto = `origin/${RAMO}`;
    const antes = git(['rev-parse', '--verify', '--quiet', 'HEAD']).saida || null; // null: pasta sem nenhum commit
    const depois = git(['rev-parse', remoto]).saida;

    // ---------- o que tem de local que se perderia ----------
    const ramoAtual = git(['rev-parse', '--abbrev-ref', 'HEAD']).saida;
    const arquivosMudados = antes ? git(['status', '--porcelain', '--untracked-files=no']).saida.split('\n').filter(Boolean) : [];
    const temHistoricoComum = antes && git(['merge-base', 'HEAD', remoto]).ok;
    const commitsLocais = temHistoricoComum ? Number(git(['rev-list', '--count', `${remoto}..HEAD`]).saida) : 0;

    if (antes === depois && ramoAtual === RAMO && arquivosMudados.length === 0) {
      ok('Já está na versão mais nova.');
    } else {
      if (arquivosMudados.length > 0 || commitsLocais > 0) {
        aviso('Esta pasta tem mudanças que não estão no GitHub:');
        if (arquivosMudados.length) explicar(`  ${arquivosMudados.length} ${arquivosMudados.length === 1 ? 'arquivo mudado' : 'arquivos mudados'} à mão`);
        if (commitsLocais) explicar(`  ${commitsLocais} ${commitsLocais === 1 ? 'commit feito' : 'commits feitos'} aqui`);
        explicar('Atualizar troca elas pela versão do GitHub (antes, guardo um backup no git, dá pra recuperar).');
        if (!(await confirmar('Atualizar mesmo assim?', false))) {
          explicar('Nada foi mudado.');
          sair(1);
        }
        // o backup: os commits num ramo, e os arquivos mudados num "stash"
        const carimbo = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
        if (commitsLocais) git(['branch', `backup-${carimbo}`]);
        if (arquivosMudados.length) git(['stash', 'push', '--message', `backup antes de atualizar ${carimbo}`]);
        ok(`Backup guardado (ramo backup-${carimbo} e/ou "git stash list")`);
      } else if (antes && !temHistoricoComum) {
        // ex.: "git init" numa pasta copiada: o git acha que é outro projeto
        aviso('Esta pasta foi ligada ao git de um jeito diferente do GitHub (sem histórico em comum).');
        explicar('Vou deixar os arquivos do projeto iguais aos do GitHub (o .env, dados, temas e Lavalink ficam).');
        if (!(await confirmar('Continuar?'))) sair(1);
      }

      // Deixa a pasta exatamente na versão do GitHub, no ramo main, sabendo de onde puxar.
      // (-f: troca também os arquivos do projeto que estiverem soltos no caminho, como numa
      // pasta que veio de ZIP. Os arquivos ignorados pelo git, como o .env, não são tocados.)
      if (!git(['checkout', '--force', '-B', RAMO, remoto]).ok) {
        falha('O git não conseguiu trocar os arquivos (algum está aberto em outro programa?). Feche tudo e tente de novo.');
        sair(1);
      }
      git(['branch', `--set-upstream-to=${remoto}`, RAMO]);

      // o que mudou (as mensagens dos commits)
      if (antes && temHistoricoComum && antes !== depois) {
        const novidades = git(['log', '--format=%s', `${antes}..${depois}`]).saida.split('\n').filter(Boolean);
        if (novidades.length) {
          ok(`Atualizado! ${novidades.length} ${novidades.length === 1 ? 'novidade' : 'novidades'}:`);
          for (const linha of novidades.slice(0, 12)) explicar(`  • ${linha}`);
          if (novidades.length > 12) explicar(`  ... e mais ${novidades.length - 12}`);
        }
      } else {
        ok('Atualizado pra versão mais nova do GitHub.');
      }
    }

    // ---------- dependências ----------
    if (!dependenciasEmDia()) {
      explicar('Instalando as dependências novas (npm install, leva um minuto)...');
      if (await rodarNpmInstall()) ok('Dependências em dia');
      else aviso('O npm install falhou agora; o XIXICA tenta de novo ao ligar.');
    }
  }

  console.log(`\n${cor.verde(cor.negrito('Pronto!'))}`);
  // (só com alguém na janela pra responder: rodando sozinho, não liga nada)
  if (WINDOWS && process.stdin.isTTY && (await confirmar('Ligar o XIXICA agora (no ícone perto do relógio)?'))) {
    spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', `${RAIZ}scripts\\bandeja.ps1`], {
      cwd: RAIZ,
      detached: true,
      stdio: 'ignore',
    }).unref();
    ok('Ligando: o ícone aparece perto do relógio em alguns segundos.');
  }
} catch (erro) {
  if (erro.message !== 'fim') {
    falha(`Algo deu errado: ${erro.message}`);
    process.exitCode = 1;
  }
}
