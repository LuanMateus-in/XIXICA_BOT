// Desinstala o XIXICA: dois cliques no "Desinstalar XIXICA.bat".
// Apaga a pasta inteira (o bot, o Lavalink, o login do YouTube, o histórico, os logs) e os atalhos
// da Área de Trabalho e do Menu Iniciar. Antes, oferece guardar uma cópia das configurações.
// O que fica fora da pasta não é apagado sozinho: o bot no Discord, a autorização da conta Google
// e os programas que outros também podem usar (Node, Java, Git, ngrok). Ele mostra isso antes de
// começar e explica no fim, item por item, como tirar.
// Roda de fora da pasta (o .bat cuida disso): o Windows não deixa apagar a pasta onde um programa
// está rodando.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { PORTATIL, RAIZ, arquivoDoNgrok, cor, existePrograma, lerEnv, temRefreshToken } from './comum.js';

const WINDOWS = process.platform === 'win32';
const PASTA = RAIZ.replace(/[\\/]+$/, '');
process.chdir(tmpdir()); // nem o próprio desinstalador pode estar "dentro" da pasta

// Sem terminal (as respostas vêm de outro programa, como nos testes): lê todas de uma vez.
const INTERATIVO = Boolean(process.stdin.isTTY);
const respostasProntas = INTERATIVO ? null : await lerRespostas();
async function lerRespostas() {
  let texto = '';
  for await (const pedaco of process.stdin) texto += pedaco;
  return texto.split(/\r?\n/);
}

const ok = (texto) => console.log(`   ${cor.verde('✔')} ${texto}`);
const aviso = (texto) => console.log(`   ${cor.amarelo('!')} ${texto}`);
const falha = (texto) => console.log(`   ${cor.vermelho('✖')} ${texto}`);
const explicar = (texto) => console.log(cor.apagado(`   ${texto}`));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function perguntar(pergunta) {
  if (!INTERATIVO) {
    console.log(`   ${pergunta}`);
    return (respostasProntas.shift() ?? '').trim();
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

// as pastas do Windows (Área de Trabalho, Menu Iniciar, Documentos), onde quer que estejam (OneDrive...)
function pastaDoWindows(nome) {
  const resultado = spawnSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetFolderPath('${nome}')`], { encoding: 'utf8' });
  return resultado.stdout?.trim() || null;
}

const portaEmUso = (porta) =>
  new Promise((resolver) => {
    const conexao = connect(porta, '127.0.0.1');
    conexao.once('connect', () => { conexao.destroy(); resolver(true); });
    conexao.once('error', () => resolver(false));
  });

// ---------- desligar ----------

// O ícone da bandeja desta pasta (o PowerShell rodando o bandeja.ps1 daqui; outro XIXICA fica).
function bandejasDestaPasta() {
  if (!WINDOWS) return [];
  const resultado = spawnSync('powershell', ['-NoProfile', '-Command',
    'Get-CimInstance Win32_Process -Filter "Name=\'powershell.exe\'" | ForEach-Object { "$($_.ProcessId)`t$($_.CommandLine)" }'],
  { encoding: 'utf8' });
  const script = `${PASTA}\\scripts\\bandeja.ps1`.toLowerCase();
  return (resultado.stdout ?? '').split(/\r?\n/)
    .filter((linha) => linha.toLowerCase().includes(script))
    .map((linha) => Number(linha.split('\t')[0]));
}

// Quem está usando a porta (netstat), se for o node ou o java: o mesmo que o parar.js faz.
function encerrarNaPorta(porta) {
  const saida = spawnSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).stdout ?? '';
  for (const linha of saida.split(/\r?\n/)) {
    const colunas = linha.trim().split(/\s+/);
    if (colunas[0] !== 'TCP' || !colunas[1]?.endsWith(`:${porta}`) || colunas.length !== 5) continue;
    const pid = Number(colunas[4]);
    const nome = (spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).stdout ?? '')
      .split(',')[0].replaceAll('"', '').trim().toLowerCase();
    if (['node.exe', 'java.exe'].includes(nome)) try { process.kill(pid); } catch { /* já tinha saído */ }
  }
}

// Fechar o ícone já desliga o XIXICA do jeito certo: o bot avisa no chat e sai das calls (o
// iniciar.js desliga quando a bandeja some). Aberto numa janela, quem fecha é a pessoa.
async function desligar(env) {
  const portas = [Number(env.PORT || 3000), Number(env.LAVALINK_PORT || 2333)];
  const ligado = async () => (await Promise.all(portas.map(portaEmUso))).some(Boolean);
  const bandejas = bandejasDestaPasta();
  if (!bandejas.length && !(await ligado())) return true;
  explicar('O XIXICA está aberto: desligando (o bot avisa no chat e sai das calls)...');
  for (const pid of bandejas) try { process.kill(pid); } catch { /* já tinha fechado */ }
  for (let i = 0; i < 30 && (await ligado()); i++) await esperar(500);
  while (await ligado()) {
    aviso('O XIXICA ainda está ligado. Se ele está numa janela, feche a janela dele (ou aperte Ctrl+C nela).');
    if (await confirmar('Já fechou? (n = desligar à força)')) {
      for (let i = 0; i < 20 && (await ligado()); i++) await esperar(500);
    } else {
      for (const porta of portas) encerrarNaPorta(porta);
      await esperar(1500);
      if (await ligado()) return false;
    }
  }
  ok('XIXICA desligado');
  return true;
}

// ---------- o que apaga ----------

// Os atalhos que o criar-atalho.ps1 fez, só os que abrem ESTA pasta (os de outro XIXICA ficam).
// PASTAS_DOS_ATALHOS no ambiente (separadas por ;): só pros testes, pra não mexer nos de verdade.
function atalhosDestaPasta() {
  if (!WINDOWS) return [];
  const pastas = process.env.PASTAS_DOS_ATALHOS?.split(';') ?? [pastaDoWindows('Desktop'), pastaDoWindows('Programs')];
  const script = `${PASTA}\\scripts\\bandeja.ps1`.toLowerCase();
  return pastas.filter(Boolean).map((pasta) => join(pasta, 'XIXICA.lnk')).filter((atalho) => {
    if (!existsSync(atalho)) return false;
    const destino = spawnSync('powershell', ['-NoProfile', '-Command', '(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATALHO).Arguments'], {
      encoding: 'utf8', env: { ...process.env, ATALHO: atalho },
    }).stdout ?? '';
    return destino.toLowerCase().includes(script);
  });
}

// O que vale guardar pra instalar de novo sem refazer o bot: as configurações, o login do
// YouTube, o histórico e os temas.
const GUARDAR = ['.env', 'lavalink/application.yml', 'dados', 'temas'];

function guardarCopia() {
  const hoje = new Date().toISOString().slice(0, 10);
  let base = (WINDOWS && pastaDoWindows('MyDocuments')) || homedir();
  if (`${base}\\`.toLowerCase().startsWith(`${PASTA}\\`.toLowerCase())) base = homedir(); // a cópia não pode ficar dentro do que vai ser apagado
  let destino = join(base, `XIXICA-backup-${hoje}`);
  for (let n = 2; existsSync(destino); n++) destino = join(base, `XIXICA-backup-${hoje}-${n}`);
  mkdirSync(destino, { recursive: true });
  for (const item of GUARDAR) {
    if (existsSync(RAIZ + item)) cpSync(RAIZ + item, join(destino, item), { recursive: true });
  }
  writeFileSync(join(destino, 'LEIA-ME.txt'), [
    'Cópia das configurações do XIXICA, feita pelo desinstalador.',
    '',
    'ATENÇÃO: o arquivo .env tem o token e o Client Secret do bot. São segredos:',
    'não mande esta pasta pra ninguém. Apague quando não precisar mais.',
    '',
    'Pra instalar de novo com tudo como estava:',
    '1. Baixe e extraia o XIXICA de novo.',
    '2. Copie tudo desta pasta pra dentro da pasta nova do XIXICA (aceite substituir).',
    '3. Dois cliques no "Instalar XIXICA.bat": é só ir apertando Enter.',
    '',
  ].join('\r\n'));
  return destino;
}

// O ngrok pela Microsoft Store (o mesmo que o instalador instala). Primeiro apaga a configuração
// dele, que tem o authtoken.
function desinstalarNgrok() {
  const configuracao = arquivoDoNgrok();
  if (configuracao) {
    rmSync(configuracao, { force: true });
    ok('Configuração do ngrok apagada (com o authtoken)');
  }
  if (existePrograma('winget', ['--version'])) {
    spawnSync('winget', ['uninstall', '--id', '9MVS1J51GMK6', '--exact', '--accept-source-agreements'], { stdio: 'inherit' });
  }
  if (existePrograma('ngrok', ['version'])) {
    aviso('Não consegui desinstalar o programa do ngrok: tire em Configurações > Aplicativos > ngrok > Desinstalar.');
    return false;
  }
  ok('ngrok desinstalado');
  return true;
}

// ---------- o que NÃO apaga ----------

// Cada item: o que ficou e, embaixo, como tirar. Mostrado resumido antes de começar e completo no fim.
function oQueFica({ env, loginDoYoutube, ngrokFica, copia }) {
  const portal = env.CLIENT_ID
    ? `https://discord.com/developers/applications/${env.CLIENT_ID}/information`
    : 'https://discord.com/developers/applications';
  const itens = [{
    titulo: 'O bot no Discord: ele continua existindo (fica offline) e continua nos servidores.',
    como: [
      `Pra apagar de vez: abra ${portal}`,
      'e, no fim da página, clique em "Excluir aplicativo" (Delete App).',
      'Ou só tire ele de um servidor: no Discord, botão direito no bot > Expulsar.',
    ],
  }];
  if (loginDoYoutube) {
    itens.push({
      titulo: 'A permissão do YouTube na sua conta Google secundária.',
      como: [
        'Não é perigoso deixar: o código de acesso estava na pasta e foi apagado junto.',
        'Pra tirar mesmo assim: entre com a conta secundária em https://myaccount.google.com/connections',
        'e remova o acesso do YouTube (pode aparecer como "YouTube on TV").',
      ],
    });
  }
  if (ngrokFica) {
    itens.push({
      titulo: 'O ngrok: continua instalado e conectado à sua conta (o authtoken fica salvo no PC).',
      antes: '(daqui a pouco eu pergunto se é pra desinstalar ele também)',
      como: ['Pra tirar: Configurações > Aplicativos > ngrok > Desinstalar.', 'A conta e o domínio grátis continuam no site do ngrok.'],
    });
  }
  if (!PORTATIL) {
    itens.push({
      titulo: 'O Node.js, o Java e o Git: outros programas do PC podem usar.',
      como: ['Se só o XIXICA usava: Configurações > Aplicativos > Node.js, Eclipse Temurin (o Java) e Git > Desinstalar.'],
    });
  } else {
    itens.push({
      titulo: 'O arquivo XIXICA-portatil.zip que você baixou, se ainda estiver nos Downloads.',
      como: ['Pode apagar.'],
    });
  }
  if (copia) {
    itens.push({
      titulo: `A cópia das configurações, em ${copia}`,
      como: ['Ela tem o token do bot: não mande pra ninguém, e apague quando não precisar mais.'],
    });
  }
  return itens;
}

// ---------- o desinstalador ----------

try {
  console.log(cor.negrito('\n🐝 Desinstalar o XIXICA'));

  // trava: só apaga uma pasta que é mesmo do XIXICA (nunca, por engano, uma pasta grande demais)
  const nome = existsSync(RAIZ + 'package.json') ? JSON.parse(readFileSync(RAIZ + 'package.json', 'utf8')).name : null;
  if (nome !== 'xixica' || !existsSync(RAIZ + 'scripts/iniciar.js') || PASTA.split(/[\\/]/).length < 3) {
    falha(`Esta pasta não parece ser a do XIXICA: não vou apagar nada (${PASTA}).`);
    process.exitCode = 1;
  } else {
    const env = lerEnv();
    const loginDoYoutube = temRefreshToken();
    const temNgrok = WINDOWS && existePrograma('ngrok', ['version']);

    console.log(`\n   ${cor.negrito('Vai ser apagado:')}`);
    console.log(`   - a pasta do XIXICA: ${PASTA}`);
    explicar('  (o bot, o Lavalink, o login do YouTube, o histórico e os logs)');
    if (WINDOWS) console.log('   - os atalhos XIXICA da Área de Trabalho e do Menu Iniciar');
    console.log(`\n   ${cor.negrito('NÃO vai ser apagado')} ${cor.apagado('(no fim eu explico como tirar, se quiser):')}`);
    for (const item of oQueFica({ env, loginDoYoutube, ngrokFica: temNgrok })) {
      console.log(`   - ${item.titulo}`);
      if (item.antes) explicar(`  ${item.antes}`);
    }
    if (existsSync(RAIZ + '.git') && existePrograma('git')) {
      const mudancas = spawnSync('git', ['status', '--porcelain'], { cwd: RAIZ, encoding: 'utf8' }).stdout?.trim();
      if (mudancas) aviso('Você mudou arquivos do código que não foram pro GitHub: eles vão ser apagados junto.');
    }
    console.log('');

    if (!(await confirmar('Desinstalar o XIXICA?', false))) {
      explicar('Nada foi apagado.');
    } else if (!(await desligar(env))) {
      falha('Não consegui desligar o XIXICA: nada foi apagado. Reinicie o computador e tente de novo.');
      process.exitCode = 1;
    } else {
      explicar('');
      explicar('Uma cópia das configurações deixa você instalar de novo depois sem refazer o bot');
      explicar('(o token, o login do YouTube, o histórico). Ela fica em Documentos.');
      const copia = (await confirmar('Guardar uma cópia das configurações?', false)) ? guardarCopia() : null;
      if (copia) ok(`Cópia guardada em ${copia}`);
      let ngrokFica = temNgrok;
      if (temNgrok) {
        explicar('');
        explicar('O ngrok é o programa que abre o painel pros amigos. Só desinstale se não usa ele pra mais nada.');
        if (await confirmar('Desinstalar o ngrok também?', false)) ngrokFica = !desinstalarNgrok();
      }

      for (const atalho of atalhosDestaPasta()) {
        rmSync(atalho, { force: true });
        ok(`Atalho apagado: ${atalho}`);
      }
      let apagou = true;
      try {
        // maxRetries: o Windows às vezes segura um arquivo por um instante (antivírus, OneDrive)
        rmSync(PASTA, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
        ok(`Pasta apagada: ${PASTA}`);
      } catch (erro) {
        apagou = false;
        falha(`Não consegui apagar a pasta inteira (${erro.code}): algum arquivo dela está aberto.`);
        explicar('Feche o que estiver aberto dela (o Explorador de Arquivos, o Bloco de Notas...) e apague à mão:');
        console.log(`   ${PASTA}`);
      }

      console.log(`\n${cor.verde(cor.negrito(apagou ? 'O XIXICA foi desinstalado.' : 'O XIXICA foi quase todo desinstalado.'))}`);
      console.log(`\n   ${cor.negrito('O que NÃO foi apagado, e como tirar, se quiser:')}`);
      oQueFica({ env, loginDoYoutube, ngrokFica, copia }).forEach((item, i) => {
        console.log(`\n   ${cor.amarelo(`${i + 1}.`)} ${item.titulo}`);
        for (const linha of item.como) explicar(`   ${linha}`);
      });
    }
  }
} catch (erro) {
  falha(`Deu um erro inesperado: ${erro.message}`);
  process.exitCode = 1;
}
console.log('');
if (INTERATIVO) await perguntar('Aperte Enter pra fechar.');
