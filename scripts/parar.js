// Botão de emergência: encerra o XIXICA quando ele ficou rodando sem janela
// (ex.: a janela foi fechada à força pelo Gerenciador de Tarefas).
// O jeito normal de desligar continua sendo fechar a janela do XIXICA ou apertar Ctrl+C:
// assim o bot avisa no chat e sai das calls. Aqui ele é encerrado na hora, sem avisar.
//
// Acha quem está usando as portas do XIXICA (3000 = bot/painel, 2333 = Lavalink, 4040 = ngrok) e encerra,
// mas SÓ se for node, java ou ngrok: outro programa usando a mesma porta não é derrubado.
// (Windows: usa o netstat e o tasklist do Windows. Em Linux/Mac, use Ctrl+C na janela do XIXICA.)
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// as portas podem ter sido trocadas no .env
const ENV = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(ENV)) process.loadEnvFile(ENV);
// 4040: o painel de inspeção local que o ngrok abre (é por ele que dá pra achar o túnel)
const PORTAS = {
  [Number(process.env.PORT ?? 3000)]: 'bot',
  [Number(process.env.LAVALINK_PORT ?? 2333)]: 'Lavalink',
  4040: 'túnel do ngrok',
};
// node scripts/parar.js --simular -> só mostra o que seria encerrado, sem encerrar nada
const SIMULAR = process.argv.includes('--simular');

// netstat -ano: lista as conexões com o PID de cada uma (funciona em qualquer Windows)
function pidsEscutando(porta) {
  const saida = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' });
  const pids = new Set();
  for (const linha of saida.split(/\r?\n/)) {
    const colunas = linha.trim().split(/\s+/);
    // TCP  127.0.0.1:3000  0.0.0.0:0  LISTENING  1234   (o estado vem traduzido em alguns Windows)
    if (colunas[0] === 'TCP' && colunas[1]?.endsWith(`:${porta}`) && colunas.length === 5) {
      const pid = Number(colunas[4]);
      if (pid > 0) pids.add(pid);
    }
  }
  return [...pids];
}

function nomeDoProcesso(pid) {
  const saida = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
  return saida.split(',')[0]?.replaceAll('"', '').trim().toLowerCase() ?? '';
}

let encerrados = 0;
for (const [porta, nome] of Object.entries(PORTAS)) {
  for (const pid of pidsEscutando(porta)) {
    const processo = nomeDoProcesso(pid);
    if (!['node.exe', 'java.exe', 'ngrok.exe'].includes(processo)) {
      console.log(`Porta ${porta}: é o programa "${processo}", não o XIXICA. Deixei quieto.`);
      continue;
    }
    if (SIMULAR) {
      console.log(`[simulação] encerraria o ${nome} (porta ${porta}, ${processo}, PID ${pid}).`);
      continue;
    }
    process.kill(pid);
    console.log(`Encerrei o ${nome} (porta ${porta}, PID ${pid}).`);
    encerrados++;
  }
}
if (!SIMULAR) console.log(encerrados ? 'Pronto, o XIXICA foi desligado.' : 'O XIXICA não estava rodando.');
