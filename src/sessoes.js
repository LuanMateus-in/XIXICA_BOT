// Sessões de login do painel: "quem é você".
// Depois que o Discord confirma quem a pessoa é (OAuth), o servidor cria uma sessão e grava
// o token dela num cookie httpOnly. Aqui fica guardado o que o token vale: quem é e até quando.
// "O que você pode fazer" (estar na call do bot) NÃO fica aqui: é conferido a cada conexão e
// a cada ação, porque a pessoa pode sair da call com o painel aberto.
// Não importa nada do projeto: o web.js cria e valida, sem precisar do index.js.
//
// As sessões ficam salvas em dados/sessoes.json (fora do git): o bot pode reiniciar que
// ninguém precisa entrar com o Discord de novo. Apagar esse arquivo = deslogar todo mundo.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Quanto tempo o login vale. Pra testar a expiração, dá pra baixar sem mexer no código:
// VALIDADE_SESSAO_MS=60000 no .env (1 minuto).
export const VALIDADE_SESSAO = Number(process.env.VALIDADE_SESSAO_MS) || 7 * 24 * 60 * 60 * 1000; // 1 semana

// ARQUIVO_SESSOES: só pros testes usarem outro arquivo
const ARQUIVO = process.env.ARQUIVO_SESSOES ?? fileURLToPath(new URL('../dados/sessoes.json', import.meta.url));

// A chave de cada sessão é o HASH do token, não o token. O arquivo fica no disco: se alguém
// copiar ele, não tem como montar um cookie que funcione (o hash não volta a ser o token).
const chave = (token) => createHash('sha256').update(token).digest('base64url');

// hash do token -> { userId, nome, expiraEm }
const sessoes = carregar();

// Lê as sessões salvas. Arquivo que não existe (primeira vez) ou estragado: começa vazio,
// sem derrubar o bot (o pior que acontece é todo mundo precisar entrar de novo).
function carregar() {
  if (!existsSync(ARQUIVO)) return new Map();
  try {
    const agora = Date.now();
    const lidas = JSON.parse(readFileSync(ARQUIVO, 'utf8'));
    return new Map(lidas.filter(([, sessao]) => sessao.expiraEm > agora));
  } catch (erro) {
    console.warn(`Não consegui ler ${ARQUIVO} (${erro.message}): todo mundo vai precisar entrar de novo`);
    return new Map();
  }
}

// Grava as sessões. Primeiro num arquivo temporário e depois troca: se o PC desligar no meio
// da gravação, o arquivo antigo continua inteiro (em vez de um JSON cortado pela metade).
// Falhar ao gravar não impede o login: a sessão continua valendo até o bot reiniciar.
function salvar() {
  try {
    mkdirSync(dirname(ARQUIVO), { recursive: true });
    writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify([...sessoes]));
    renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
  } catch (erro) {
    console.error(`Não consegui salvar as sessões em ${ARQUIVO}:`, erro.message);
  }
}

// Cria uma sessão e devolve o token (o que vai no cookie).
export function criarSessao({ userId, nome }) {
  apagarVencidas();
  // 24 bytes aleatórios = 192 bits: impossível de adivinhar. base64url: seguro em cookie
  const token = randomBytes(24).toString('base64url');
  sessoes.set(chave(token), { userId, nome, expiraEm: Date.now() + VALIDADE_SESSAO });
  salvar();
  return token;
}

// Devolve a sessão do token, ou null se ele não existir ou já tiver vencido.
export function validarSessao(token) {
  if (typeof token !== 'string') return null;
  const sessao = sessoes.get(chave(token));
  if (!sessao) return null;
  if (Date.now() > sessao.expiraEm) {
    sessoes.delete(chave(token));
    salvar();
    return null;
  }
  return sessao;
}

// Logout: o token deixa de valer na hora (mesmo que alguém ainda tenha o cookie).
export function apagarSessao(token) {
  if (typeof token === 'string' && sessoes.delete(chave(token))) salvar();
}

// Tokens que ninguém mais usou nunca passam pelo validarSessao: limpa eles de vez em quando
// (a cada sessão nova), pra a lista não crescer pra sempre.
function apagarVencidas() {
  const agora = Date.now();
  for (const [hash, sessao] of sessoes) {
    if (agora > sessao.expiraEm) sessoes.delete(hash);
  }
}
