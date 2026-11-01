// Sessões de login do painel: "quem é você".
// Depois que o Discord confirma quem a pessoa é (OAuth), o servidor cria uma sessão e grava
// o token dela num cookie httpOnly. Aqui fica guardado o que o token vale: quem é e até quando.
// "O que você pode fazer" (estar na call do bot) NÃO fica aqui: é conferido a cada conexão e
// a cada ação, porque a pessoa pode sair da call com o painel aberto.
// Não importa nada do projeto: o web.js cria e valida, sem precisar do index.js.
import { randomBytes } from 'node:crypto';

// Quanto tempo o login vale. Pra testar a expiração, dá pra baixar sem mexer no código:
// VALIDADE_SESSAO_MS=60000 no .env (1 minuto).
export const VALIDADE_SESSAO = Number(process.env.VALIDADE_SESSAO_MS) || 7 * 24 * 60 * 60 * 1000; // 1 semana

// token -> { userId, nome, expiraEm }
// Fica na memória: se o bot reiniciar, todo mundo precisa entrar com o Discord de novo.
const sessoes = new Map();

// Cria uma sessão e devolve o token (o que vai no cookie).
export function criarSessao({ userId, nome }) {
  apagarVencidas();
  // 24 bytes aleatórios = 192 bits: impossível de adivinhar. base64url: seguro em cookie
  const token = randomBytes(24).toString('base64url');
  sessoes.set(token, { userId, nome, expiraEm: Date.now() + VALIDADE_SESSAO });
  return token;
}

// Devolve a sessão do token, ou null se ele não existir ou já tiver vencido.
export function validarSessao(token) {
  if (typeof token !== 'string') return null;
  const sessao = sessoes.get(token);
  if (!sessao) return null;
  if (Date.now() > sessao.expiraEm) {
    sessoes.delete(token);
    return null;
  }
  return sessao;
}

// Logout: o token deixa de valer na hora (mesmo que alguém ainda tenha o cookie).
export function apagarSessao(token) {
  sessoes.delete(token);
}

// Tokens que ninguém mais usou nunca passam pelo validarSessao: limpa eles de vez em quando
// (a cada sessão nova), pra o Map não crescer pra sempre.
function apagarVencidas() {
  const agora = Date.now();
  for (const [token, sessao] of sessoes) {
    if (agora > sessao.expiraEm) sessoes.delete(token);
  }
}
