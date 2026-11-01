// Sessões do painel: o "ingresso" que o /painel entrega para cada pessoa.
// O link leva ?token=..., um valor aleatório e imprevisível. Aqui fica guardado o que ele vale:
// em qual servidor do Discord entra, como quem, e até quando.
// Não importa nada do projeto: o index.js cria sessões, o web.js valida, e nenhum dos dois
// precisa importar o outro.
import { randomBytes } from 'node:crypto';

// Quanto tempo um link vale. Pra testar a expiração, dá pra baixar sem mexer no código:
// VALIDADE_SESSAO_MS=60000 no .env (1 minuto).
export const VALIDADE_SESSAO = Number(process.env.VALIDADE_SESSAO_MS) || 6 * 60 * 60 * 1000; // 6 horas

// token -> { guildId, userId, nome, expiraEm }
// Fica na memória: se o bot reiniciar, todos os links param de valer (é só usar /painel de novo).
const sessoes = new Map();

// Cria uma sessão e devolve o token (o que vai no link).
export function criarSessao({ guildId, userId, nome }) {
  apagarVencidas();
  // 24 bytes aleatórios = 192 bits: impossível de adivinhar. base64url não tem + / =,
  // então vai direto na URL sem precisar escapar.
  const token = randomBytes(24).toString('base64url');
  sessoes.set(token, { guildId, userId, nome, expiraEm: Date.now() + VALIDADE_SESSAO });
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

// Links que ninguém mais abriu nunca passam pelo validarSessao: limpa eles de vez em quando
// (a cada sessão nova), pra o Map não crescer pra sempre.
function apagarVencidas() {
  const agora = Date.now();
  for (const [token, sessao] of sessoes) {
    if (agora > sessao.expiraEm) sessoes.delete(token);
  }
}
