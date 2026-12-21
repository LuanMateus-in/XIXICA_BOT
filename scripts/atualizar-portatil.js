// Atualiza a versão PORTÁTIL (o ZIP da página de Releases): baixa o ZIP da Release mais nova e
// troca os arquivos do XIXICA pelos dele. Quem chama é o atualizar.js, depois de conferir que o
// XIXICA está desligado (a versão com Git continua lá).
// O que é de quem hospeda nunca é tocado: .env, dados/, temas/, logs/, e no lavalink/ o
// application.yml (com o login do YouTube) e os plugins.
// O "Atualizar XIXICA.bat" roda isto com uma CÓPIA do node.exe, de fora da pasta: o Node da
// pasta runtime/ também é trocado, e o Windows não deixa trocar um programa que está aberto.
import { spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RAIZ, ultimaRelease, versaoMaisNova, versaoPortatil } from './comum.js';

// o que fica como está: é de quem hospeda
const PRESERVAR = new Set(['.env', 'dados', 'temas', 'logs']);
// dentro de lavalink/, só estes vêm do ZIP (o application.yml e os plugins ficam)
const DO_LAVALINK = ['Lavalink.jar', 'application.example.yml'];

// baixa um arquivo mostrando o progresso de 10 em 10%
async function baixar(url, destino, total) {
  const resposta = await fetch(url, { headers: { 'User-Agent': 'XIXICA' } });
  if (!resposta.ok) throw new Error(`o GitHub respondeu ${resposta.status}`);
  const arquivo = createWriteStream(destino);
  let baixado = 0;
  let ultimo = 0;
  process.stdout.write('   ');
  for await (const pedaco of resposta.body) {
    baixado += pedaco.length;
    if (!arquivo.write(pedaco)) await new Promise((r) => arquivo.once('drain', r));
    const porcentagem = total ? Math.floor((baixado / total) * 10) * 10 : 0;
    if (porcentagem > ultimo) {
      ultimo = porcentagem;
      process.stdout.write(`${porcentagem}% `);
    }
  }
  process.stdout.write('\n');
  await new Promise((pronto, falhou) => arquivo.end((erro) => (erro ? falhou(erro) : pronto())));
}

// Troca os arquivos da pasta pelos da versão nova (a pasta "XIXICA" de dentro do ZIP).
function trocarArquivos(nova) {
  for (const item of readdirSync(nova)) {
    if (PRESERVAR.has(item)) continue;
    if (item === 'lavalink') {
      for (const arquivo of DO_LAVALINK) {
        if (existsSync(join(nova, 'lavalink', arquivo))) cpSync(join(nova, 'lavalink', arquivo), join(RAIZ, 'lavalink', arquivo));
      }
      continue;
    }
    // uma pasta é trocada inteira: arquivos que saíram da versão nova não ficam pra trás
    rmSync(join(RAIZ, item), { recursive: true, force: true });
    cpSync(join(nova, item), join(RAIZ, item), { recursive: true });
  }
}

// A atualização em si. Recebe as funções de mensagem do atualizar.js.
// Devolve true se deu certo (ou se já estava na versão mais nova).
export async function atualizarPeloZip({ ok, aviso, falha, explicar }) {
  const atual = versaoPortatil();
  explicar(`Esta pasta está na versão ${atual}. Procurando a mais nova no GitHub...`);
  const release = await ultimaRelease();
  if (!release) {
    falha('Não consegui consultar o GitHub. Confira a internet e tente de novo.');
    return false;
  }
  if (!versaoMaisNova(release.versao, atual)) {
    ok(`Já está na versão mais nova (${atual}).`);
    return true;
  }
  if (!release.zip) {
    falha(`A versão ${release.versao} ainda não tem o ZIP pronto no GitHub. Tente de novo daqui a alguns minutos.`);
    return false;
  }

  const pasta = mkdtempSync(join(tmpdir(), 'xixica-atualizacao-'));
  try {
    explicar(`Baixando a versão ${release.versao} (${Math.round(release.zip.tamanho / 1e6)} MB)...`);
    const zip = join(pasta, release.zip.nome);
    await baixar(release.zip.url, zip, release.zip.tamanho);

    explicar('Descompactando...');
    // o tar do Windows (10 e 11) abre ZIP (pelo caminho dele: outro tar no PATH pode não abrir)
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    if (spawnSync(tar, ['-xf', zip, '-C', pasta]).status !== 0 || !existsSync(join(pasta, 'XIXICA', 'portatil.json'))) {
      falha('O ZIP baixado veio estragado. Tente de novo.');
      return false;
    }

    explicar('Trocando os arquivos (o .env, os dados, os temas e o login do YouTube ficam)...');
    try {
      trocarArquivos(join(pasta, 'XIXICA'));
    } catch (erro) {
      // o mais comum: algum arquivo aberto em outro programa
      falha(`Não consegui trocar um arquivo (${erro.message}).`);
      explicar('Feche o XIXICA e qualquer janela aberta nesta pasta, e rode o "Atualizar XIXICA.bat" de novo.');
      return false;
    }

    ok(`Atualizado: ${atual} → ${release.versao}`);
    // as novidades: o que vem depois do título "O que mudou" no texto da Release (antes dele
    // ficam as instruções de instalação, que aqui não interessam)
    const linhas = release.notas.split(/\r?\n/).map((l) => l.trim());
    const inicio = linhas.findIndex((l) => /^#+\s*O que mudou/i.test(l));
    const novidades = linhas.slice(inicio + 1).filter((l) => l && !l.startsWith('#'));
    if (inicio >= 0 && novidades.length) {
      explicar('O que mudou:');
      for (const linha of novidades.slice(0, 12)) explicar(`  ${linha.replace(/^- /, '• ')}`);
      if (novidades.length > 12) explicar(`  ... e mais ${novidades.length - 12}`);
    }
    return true;
  } catch (erro) {
    falha(`Não consegui baixar a versão nova (${erro.message}).`);
    aviso('Nada foi trocado: a versão de antes continua funcionando.');
    return false;
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}
