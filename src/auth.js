// Login com o Discord (OAuth2, fluxo "Authorization Code"). Responde só "quem é você?".
// "O que você pode fazer?" (estar na call do bot) é do web.js, conferido a cada ação.
//
// O fluxo:
// 1. /auth/login      -> gera um state aleatório, guarda num cookie curto e manda pro Discord
// 2. (Discord)        -> a pessoa autoriza e o Discord volta pra /auth/callback?code=...&state=...
// 3. /auth/callback   -> confere o state; o SERVIDOR (nunca o navegador) troca o code por um
//                        access token usando o client_secret; pergunta ao Discord quem é a pessoa;
//                        cria a nossa sessão e grava o cookie. O access token do Discord é jogado
//                        fora: só precisávamos saber quem é.
// 4. /auth/eu         -> o painel pergunta "estou logado?"
// 5. /auth/sair       -> logout
import { randomBytes } from 'node:crypto';
import { apagarSessao, criarSessao, validarSessao, VALIDADE_SESSAO } from './sessoes.js';

const PAINEL_URL = process.env.PAINEL_URL ?? 'http://localhost:3000';
const REDIRECT_URI = `${PAINEL_URL}/auth/callback`;
const DISCORD_AUTORIZAR = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN = 'https://discord.com/api/oauth2/token';
const DISCORD_EU = 'https://discord.com/api/users/@me';

export const COOKIE_SESSAO = 'xixica_sessao';
const COOKIE_STATE = 'xixica_state';
const VALIDADE_STATE = 10 * 60 * 1000; // 10 minutos pra pessoa autorizar no Discord

// Opções de todo cookie nosso:
// - httpOnly: o JavaScript da página não lê (nem um bug de XSS rouba a sessão);
// - sameSite 'lax': o navegador não manda o cookie em pedidos vindos de outros sites
//   (mas manda na volta do Discord, que é uma navegação normal);
// - secure: só por HTTPS. Liga sozinho quando o PAINEL_URL for https (na hospedagem).
const OPCOES_COOKIE = { httpOnly: true, sameSite: 'lax', secure: PAINEL_URL.startsWith('https://') };

// Lê um cookie do cabeçalho "Cookie: a=1; b=2". Sem instalar nada, e serve tanto pro Express
// (req.headers.cookie) quanto pro handshake do socket (socket.handshake.headers.cookie).
export function lerCookie(cabecalho, nome) {
  for (const parte of (cabecalho ?? '').split('; ')) {
    const igual = parte.indexOf('=');
    if (igual > 0 && parte.slice(0, igual) === nome) {
      try {
        return decodeURIComponent(parte.slice(igual + 1));
      } catch {
        return null; // valor malformado (ex.: "%E0%A4%A"): trata como se não existisse
      }
    }
  }
  return null;
}

// a sessão de quem fez o pedido (pelo cookie), ou null
export function sessaoDoCookie(cabecalho) {
  return validarSessao(lerCookie(cabecalho, COOKIE_SESSAO));
}

// página simples pros erros do login (com link pra tentar de novo)
function paginaDeErro(res, status, mensagem) {
  res.status(status).type('html').send(
    `<!doctype html><meta charset="utf-8"><title>XIXICA</title>` +
      `<p>${mensagem}</p><p><a href="/auth/login">Tentar de novo</a> · <a href="/">Voltar ao painel</a></p>`,
  );
}

export function registrarRotasDeLogin(app) {
  if (!process.env.DISCORD_CLIENT_SECRET) {
    console.warn('Login do painel desligado: falta DISCORD_CLIENT_SECRET no .env');
  }

  app.get('/auth/login', (req, res) => {
    if (!process.env.DISCORD_CLIENT_SECRET) {
      return paginaDeErro(res, 500, 'O login ainda não foi configurado (falta DISCORD_CLIENT_SECRET no .env do bot).');
    }
    // state: contra CSRF. Sem ele, um site malicioso poderia mandar o seu navegador pro nosso
    // /auth/callback com um code da conta DELE, e você ficaria logado como outra pessoa.
    // Guardamos num cookie e conferimos na volta: só aceita o callback do login que VOCÊ começou.
    const state = randomBytes(16).toString('base64url');
    res.cookie(COOKIE_STATE, state, { ...OPCOES_COOKIE, maxAge: VALIDADE_STATE, path: '/auth' });

    const parametros = new URLSearchParams({
      client_id: process.env.CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: 'identify', // o mínimo: só quem é. Em qual call a pessoa está, o bot já sabe sozinho
      state,
    });
    res.redirect(`${DISCORD_AUTORIZAR}?${parametros}`);
  });

  app.get('/auth/callback', async (req, res) => {
    const { code, state, error } = req.query;
    const stateEsperado = lerCookie(req.headers.cookie, COOKIE_STATE);
    // o state só serve uma vez: apaga já, deu certo ou não
    res.clearCookie(COOKIE_STATE, { ...OPCOES_COOKIE, path: '/auth' });

    // a pessoa clicou em "Cancelar" no Discord
    if (error) return paginaDeErro(res, 400, 'O login foi cancelado.');
    if (typeof code !== 'string' || typeof state !== 'string' || !stateEsperado || state !== stateEsperado) {
      return paginaDeErro(res, 400, 'Login inválido ou expirado.');
    }

    try {
      // troca o code por um access token. Só o servidor pode: precisa do client_secret
      const respostaToken = await fetch(DISCORD_TOKEN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.CLIENT_ID,
          client_secret: process.env.DISCORD_CLIENT_SECRET,
          grant_type: 'authorization_code',
          code,
          redirect_uri: REDIRECT_URI,
        }),
      });
      if (!respostaToken.ok) {
        console.error('Login: o Discord recusou o code:', respostaToken.status, await respostaToken.text());
        return paginaDeErro(res, 400, 'O Discord recusou o login. Tente de novo.');
      }
      const { access_token: accessToken } = await respostaToken.json();

      // quem é a pessoa (com o access token, que depois disso é jogado fora)
      const respostaEu = await fetch(DISCORD_EU, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!respostaEu.ok) {
        console.error('Login: falhou ao buscar o usuário:', respostaEu.status, await respostaEu.text());
        return paginaDeErro(res, 502, 'Não consegui falar com o Discord. Tente de novo.');
      }
      const eu = await respostaEu.json();

      // nome global por enquanto; o apelido no servidor vem do bot quando a pessoa conecta
      const token = criarSessao({ userId: eu.id, nome: eu.global_name ?? eu.username });
      res.cookie(COOKIE_SESSAO, token, { ...OPCOES_COOKIE, maxAge: VALIDADE_SESSAO, path: '/' });
      res.redirect('/');
    } catch (erro) {
      console.error('Login: erro inesperado:', erro);
      paginaDeErro(res, 502, 'Não consegui falar com o Discord. Tente de novo.');
    }
  });

  // o painel pergunta "estou logado?" ao abrir: { nome } ou 401
  app.get('/auth/eu', (req, res) => {
    const sessao = sessaoDoCookie(req.headers.cookie);
    if (!sessao) return res.status(401).json({ erro: 'Não está logado' });
    // id: o painel usa pra saber quais músicas e votos são de quem está olhando
    res.json({ id: sessao.userId, nome: sessao.nome });
  });

  // logout: apaga a sessão no servidor (o token deixa de valer) e o cookie no navegador
  app.get('/auth/sair', (req, res) => {
    apagarSessao(lerCookie(req.headers.cookie, COOKIE_SESSAO));
    res.clearCookie(COOKIE_SESSAO, { ...OPCOES_COOKIE, path: '/' });
    res.redirect('/');
  });
}
