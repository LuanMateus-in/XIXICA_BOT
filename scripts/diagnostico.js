// Confere a instalação inteira do XIXICA e diz, em português, o que está certo, o que está
// errado e como consertar: npm run diagnostico (ou "Conferir instalação" no ícone da bandeja).
// Só lê e pergunta: não muda nenhum arquivo. Nunca mostra segredos (token, senhas): no
// máximo diz se estão certos.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ARQUIVO_ENV, ARQUIVO_JAR, ARQUIVO_YML, JAVA_MINIMO, NODE_MINIMO, PORTATIL, RAIZ, cor, dependenciasFaltando, discord,
  enderecoDeRetorno, existePrograma, lerEnv, linkDeConvite, ngrokTemConta, secretValido, senhaDoYml, temRefreshToken,
  ultimaRelease, versaoDoJava, versaoDoNode, versaoMaisNova, versaoPortatil,
} from './comum.js';

let erros = 0;
let avisos = 0;
const ok = (texto) => console.log(`  ${cor.verde('✔')} ${texto}`);
const aviso = (texto, dica) => {
  avisos++;
  console.log(`  ${cor.amarelo('!')} ${texto}`);
  if (dica) console.log(cor.apagado(`      ${dica}`));
};
const erro = (texto, dica) => {
  erros++;
  console.log(`  ${cor.vermelho('✖')} ${texto}`);
  if (dica) console.log(cor.amarelo(`      → ${dica}`));
};
const secao = (titulo) => console.log(`\n${cor.negrito(titulo)}`);

// alguém escutando nesta porta?
const portaEmUso = (porta) =>
  new Promise((resolver) => {
    const conexao = connect(porta, '127.0.0.1');
    conexao.once('connect', () => { conexao.destroy(); resolver(true); });
    conexao.once('error', () => resolver(false));
  });

// um fetch que não trava o diagnóstico se a internet ou o serviço não responder
async function buscar(url, opcoes = {}) {
  try {
    return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(10000) });
  } catch {
    return null;
  }
}

console.log(cor.negrito('\nConferindo a instalação do XIXICA...'));
console.log(cor.apagado(`Pasta: ${RAIZ}`));

// ---------- programas ----------
secao('Programas');
if (versaoDoNode() >= NODE_MINIMO) ok(`Node.js ${process.versions.node}`);
else erro(`Node.js ${process.versions.node} é antigo demais (precisa do ${NODE_MINIMO} ou mais novo)`, 'Rode o "Instalar XIXICA.bat": ele atualiza.');

const java = versaoDoJava();
if (java === null) erro('Java não instalado (o Lavalink precisa dele pra tocar o áudio)', 'Rode o "Instalar XIXICA.bat": ele instala.');
else if (java < JAVA_MINIMO) erro(`Java ${java} é antigo demais (precisa do ${JAVA_MINIMO} ou mais novo)`, 'Rode o "Instalar XIXICA.bat": ele instala um novo.');
else ok(`Java ${java}`);

// a versão portátil atualiza baixando o ZIP novo: o Git não faz falta
const temGit = !PORTATIL && existePrograma('git');
if (PORTATIL) ok(`Versão portátil ${versaoPortatil()}: o Node e o Java vêm na pasta`);
else if (temGit) ok('Git (pra atualizar o projeto)');
else aviso('Git não instalado: o "Atualizar XIXICA" não vai funcionar', 'O "Instalar XIXICA.bat" instala.');

// ---------- projeto ----------
secao('Projeto');
// (a versão portátil traz o painel pronto, sem as dependências dele)
const pastasComDependencias = PORTATIL ? [['do bot', RAIZ]] : [['do bot', RAIZ], ['do painel', `${RAIZ}painel`]];
for (const [nome, pasta] of pastasComDependencias) {
  const faltam = dependenciasFaltando(pasta);
  if (faltam.length === 0) ok(`Dependências ${nome}`);
  else if (faltam[0] === '(desatualizadas)') aviso(`Dependências ${nome} desatualizadas`, 'O XIXICA instala sozinho ao ligar (ou rode npm install).');
  else erro(`Faltam dependências ${nome}: ${faltam.slice(0, 4).join(', ')}${faltam.length > 4 ? '...' : ''}`, 'O XIXICA instala sozinho ao ligar (ou rode npm install nesta pasta).');
}

// O painel compila? (o build de verdade, numa pasta temporária: não mexe no painel que está no ar)
// É o que deixava o painel em branco quando o build falhava sem ninguém ver.
if (!PORTATIL && dependenciasFaltando(`${RAIZ}painel`).length === 0) {
  const pastaTeste = mkdtempSync(join(tmpdir(), 'xixica-build-'));
  const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', pastaTeste, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: `${RAIZ}painel`,
    encoding: 'utf8',
  });
  rmSync(pastaTeste, { recursive: true, force: true });
  if (build.status === 0) ok('O painel compila');
  else {
    erro('O build do painel falha (o painel pode abrir em branco ou desatualizado)', 'Mande o erro abaixo pra quem mantém o projeto.');
    console.log(cor.apagado(`${build.stderr}${build.stdout}`.trim().split(/\r?\n/).slice(-8).map((l) => `      ${l}`).join('\n')));
  }
}
const indice = `${RAIZ}painel/dist/index.html`;
if (existsSync(indice)) ok(PORTATIL ? 'Painel pronto (vem no ZIP)' : `Painel gerado em ${new Date(statSync(indice).mtimeMs).toLocaleString('pt-BR')}`);
else if (PORTATIL) erro('Falta o painel nesta pasta', 'Baixe o ZIP de novo na página de Releases e descompacte por cima.');
else aviso('O painel ainda não foi gerado', 'O XIXICA gera ao ligar.');

// ---------- .env ----------
secao('Configuração (.env)');
const env = lerEnv();
if (!existsSync(ARQUIVO_ENV)) {
  erro('Não existe o arquivo .env: o XIXICA não foi configurado', 'Rode o "Instalar XIXICA.bat".');
} else {
  ok('Arquivo .env encontrado');
  for (const [chave, explicacao] of [
    ['DISCORD_TOKEN', 'o token do bot'],
    ['CLIENT_ID', 'o Application ID'],
    ['DISCORD_CLIENT_SECRET', 'o Client Secret, sem ele ninguém entra no painel'],
  ]) {
    if (!env[chave]) erro(`Falta ${chave}: ${explicacao}`, 'Rode o "Instalar XIXICA.bat" pra preencher.');
  }
  if (env.PAINEL_URL && !/^https?:\/\/[^/\s]+$/.test(env.PAINEL_URL.replace(/\/+$/, ''))) {
    erro(`PAINEL_URL em formato estranho: ${env.PAINEL_URL}`, 'Use https://seu-dominio.ngrok-free.dev (sem nada depois do domínio) ou deixe vazio.');
  } else if (env.PAINEL_URL?.endsWith('/')) {
    aviso('PAINEL_URL termina com "/"', 'Funciona, mas o endereço de retorno do login precisa ser exatamente o mostrado mais abaixo.');
  }
}
const painelUrl = (env.PAINEL_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, '');

// ---------- Discord ----------
secao('Discord');
if (env.DISCORD_TOKEN) {
  const eu = await discord('/users/@me', env.DISCORD_TOKEN).catch(() => null);
  if (!eu) {
    erro('Não consegui falar com o Discord', 'Confira a internet.');
  } else if (eu.status === 401) {
    erro('O Discord recusou o DISCORD_TOKEN', 'Gere outro no Developer Portal (Bot > Reset Token) e rode o "Instalar XIXICA.bat".');
  } else if (eu.status !== 200) {
    erro(`O Discord respondeu ${eu.status} ao conferir o token`);
  } else {
    ok(`Token válido: o bot é "${eu.dados.username}"`);
    const app = await discord('/oauth2/applications/@me', env.DISCORD_TOKEN);
    const idDoApp = app.dados?.id;
    if (env.CLIENT_ID && idDoApp && env.CLIENT_ID !== idDoApp) {
      erro('O CLIENT_ID não é o deste bot (o token e o CLIENT_ID são de apps diferentes)', 'Rode o "Instalar XIXICA.bat": ele preenche o CLIENT_ID sozinho a partir do token.');
    } else if (idDoApp) {
      ok('CLIENT_ID combina com o token');
    }

    // em quais servidores o bot está
    const servidores = await discord('/users/@me/guilds', env.DISCORD_TOKEN);
    const lista = Array.isArray(servidores.dados) ? servidores.dados : [];
    const convite = linkDeConvite(idDoApp ?? env.CLIENT_ID);
    if (lista.length === 0) erro('O bot não está em nenhum servidor', `Convide pelo link: ${convite}`);
    else ok(`O bot está em ${lista.length} ${lista.length === 1 ? 'servidor' : 'servidores'}: ${lista.slice(0, 5).map((g) => g.name).join(', ')}${lista.length > 5 ? '...' : ''}`);

    // GUILD_ID (opcional): o erro clássico é colar o ID do bot ou de outro servidor
    if (env.GUILD_ID) {
      if (env.GUILD_ID === idDoApp || env.GUILD_ID === eu.dados.id) {
        erro('O GUILD_ID é o ID do próprio bot, não de um servidor', 'Apague a linha GUILD_ID do .env (os comandos passam a valer em todos os servidores).');
      } else if (!lista.some((g) => g.id === env.GUILD_ID)) {
        erro('O GUILD_ID é de um servidor em que o bot não está: os comandos não aparecem', 'Apague a linha GUILD_ID do .env, ou convide o bot pra esse servidor.');
      } else {
        ok(`GUILD_ID: comandos só no servidor "${lista.find((g) => g.id === env.GUILD_ID).name}"`);
      }
    }

    if (env.DISCORD_CLIENT_SECRET && idDoApp) {
      if (await secretValido(idDoApp, env.DISCORD_CLIENT_SECRET).catch(() => false)) ok('Client Secret válido');
      else erro('O Discord recusou o DISCORD_CLIENT_SECRET (o login do painel não vai funcionar)', 'Gere outro em OAuth2 > Client Secret > Reset Secret e rode o "Instalar XIXICA.bat".');
    }

    // o endereço de retorno do login: o Discord não deixa conferir de fora, então fica o lembrete exato
    aviso(`Lembrete: em OAuth2 > Redirects precisa estar ${cor.negrito(enderecoDeRetorno(painelUrl))}`,
      `Confira (e clique em Save Changes): https://discord.com/developers/applications/${idDoApp}/oauth2`);
  }
}

// ---------- Lavalink ----------
secao('Lavalink (o que toca o áudio)');
const lavalinkLocal = ['127.0.0.1', 'localhost', undefined, ''].includes(env.LAVALINK_HOST);
if (!lavalinkLocal) {
  ok(`Usando o Lavalink de ${env.LAVALINK_HOST} (outra máquina)`);
} else {
  if (existsSync(ARQUIVO_JAR)) ok('Lavalink.jar');
  else aviso('Falta o Lavalink.jar', 'O XIXICA baixa sozinho ao ligar.');
  if (!existsSync(ARQUIVO_YML)) aviso('Falta o lavalink/application.yml', 'O XIXICA cria sozinho ao ligar.');
  else if (env.LAVALINK_PASSWORD && senhaDoYml() !== env.LAVALINK_PASSWORD) aviso('A senha do application.yml é diferente da do .env', 'O XIXICA iguala sozinho ao ligar.');
  else ok('application.yml com a mesma senha do .env');
  if (temRefreshToken()) ok('Login do YouTube salvo');
  else aviso('O login do YouTube ainda não foi feito', 'Na primeira vez que ligar, o XIXICA mostra um link e um código (use uma conta Google secundária).');
}
const portaLavalink = Number(env.LAVALINK_PORT || 2333);
if (lavalinkLocal && (await portaEmUso(portaLavalink))) {
  const base = `http://127.0.0.1:${portaLavalink}`;
  const versao = await buscar(`${base}/version`, { headers: { Authorization: env.LAVALINK_PASSWORD ?? '' } });
  // (o Lavalink responde 401 sem senha e 403 com a senha errada)
  if (versao?.status === 401 || versao?.status === 403) erro('O Lavalink ligado recusou a senha do .env', 'Desligue e ligue o XIXICA (ele iguala as senhas).');
  else if (!versao?.ok) erro(`O Lavalink ligado respondeu ${versao?.status ?? 'nada'}`, 'Veja o logs/lavalink.log.');
  else {
    ok(`Lavalink ligado (versão ${await versao.text()})`);
    const info = await (await buscar(`${base}/v4/info`, { headers: { Authorization: env.LAVALINK_PASSWORD } }))?.json().catch(() => null);
    if (info?.sourceManagers?.includes('youtube')) ok('Plugin do YouTube carregado');
    else if (info) erro('O plugin do YouTube não carregou', 'Veja o logs/lavalink.log.');
  }
} else {
  console.log(cor.apagado('  (o Lavalink está desligado: ligue o XIXICA pra conferir a senha e o YouTube)'));
}

// ---------- painel e ngrok ----------
secao('Painel e túnel');
const usaTunel = painelUrl.startsWith('https://');
if (!usaTunel) {
  ok(`Painel só neste PC (${painelUrl})`);
} else if (!existePrograma('ngrok', ['version'])) {
  erro('O ngrok não está instalado: o painel não abre de fora', 'Instale pela Microsoft Store (link na página https://ngrok.com/download).');
} else {
  ok('ngrok instalado');
  if (ngrokTemConta()) ok('ngrok conectado a uma conta');
  else erro('O ngrok não está conectado à sua conta', 'Rode o "Instalar XIXICA.bat" (ele pede o authtoken) ou: ngrok config add-authtoken SEU_TOKEN');
}

const portaPainel = Number(env.PORT || 3000);
if (await portaEmUso(portaPainel)) {
  const local = await buscar(`http://127.0.0.1:${portaPainel}/`);
  const html = local ? await local.text() : '';
  if (local?.ok && html.includes('id="root"')) ok(`O painel responde neste PC (http://localhost:${portaPainel})`);
  else erro(`O painel neste PC respondeu ${local?.status ?? 'nada'}`, 'Desligue e ligue o XIXICA e veja se a janela mostra erro no build.');

  if (usaTunel) {
    const publico = await buscar(`${painelUrl}/`, { headers: { 'ngrok-skip-browser-warning': '1' } });
    const texto = publico ? await publico.text() : '';
    const codigo = texto.match(/ERR_NGROK_\d+/)?.[0];
    if (publico?.ok && texto.includes('id="root"')) ok(`O painel abre de fora (${painelUrl})`);
    else if (codigo === 'ERR_NGROK_3200') erro('O túnel do ngrok está desligado', 'Veja o logs/ngrok.log: costuma ser o authtoken, ou o domínio do PAINEL_URL não é o da sua conta.');
    else erro(`O endereço público respondeu ${codigo ?? publico?.status ?? 'nada'}`, 'Veja o logs/ngrok.log.');
  }
} else {
  console.log(cor.apagado('  (o XIXICA está desligado: ligue ele pra conferir se o painel e o túnel respondem)'));
}

// ---------- atualização ----------
secao('Atualização');
if (PORTATIL) {
  // compara com a Release mais nova do GitHub
  const release = await ultimaRelease();
  if (!release) aviso('Não consegui consultar o GitHub', 'Confira a internet.');
  else if (versaoMaisNova(release.versao, versaoPortatil())) {
    aviso(`Tem versão nova: ${release.versao} (esta pasta está na ${versaoPortatil()})`, 'Dois cliques no "Atualizar XIXICA.bat".');
  } else ok(`Projeto atualizado (versão ${versaoPortatil()})`);
} else if (!temGit) {
  console.log(cor.apagado('  (sem Git, não dá pra conferir)'));
} else if (!existsSync(`${RAIZ}.git`)) {
  aviso('Esta pasta não veio do git (foi baixada em ZIP?)', 'O "Atualizar XIXICA.bat" conserta isso na primeira vez.');
} else {
  // GIT_TERMINAL_PROMPT=0: se o GitHub pedir login, falha em vez de ficar esperando
  const git = (args) => spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 30000 });
  const ramo = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
  const busca = git(['fetch', '--quiet', 'origin']);
  if (busca.status !== 0) {
    aviso('Não consegui consultar o GitHub', 'Confira a internet. O "Atualizar XIXICA.bat" mostra o motivo.');
  } else {
    const atras = Number(git(['rev-list', '--count', `HEAD..origin/main`]).stdout.trim() || 0);
    if (ramo !== 'main') aviso(`A pasta está no ramo "${ramo}", não no "main"`, 'O "Atualizar XIXICA.bat" conserta.');
    if (atras > 0) aviso(`Tem atualização: ${atras} ${atras === 1 ? 'mudança nova' : 'mudanças novas'} no GitHub`, 'Dois cliques no "Atualizar XIXICA.bat".');
    else ok('Projeto atualizado');
  }
}

// ---------- resumo ----------
console.log('');
if (erros === 0 && avisos <= 1) console.log(cor.verde(cor.negrito('Tudo certo!')));
else if (erros === 0) console.log(cor.amarelo(`Nenhum erro, ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'} (veja acima).`));
else console.log(cor.vermelho(cor.negrito(`${erros} ${erros === 1 ? 'problema' : 'problemas'} pra resolver (veja as setas → acima).`)));
if (erros) {
  console.log(cor.apagado('Não conseguiu resolver? No ícone do XIXICA, "Gerar pacote pra suporte" (ou npm run suporte): cria um'));
  console.log(cor.apagado('ZIP na Área de Trabalho, sem o token nem as senhas, pra você mandar pra quem vai te ajudar.'));
}
process.exitCode = erros ? 1 : 0;
