// Os "modos da call": preferências de cada servidor do Discord, que ficam valendo de uma call
// pra outra (salvas em dados/preferencias.json, fora do git).
// Não importa nada do projeto: quem usa é o musica.js, a votação, a rádio, o painel e o /modo.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Os modos que existem e como cada servidor começa.
//   filaJusta -> as músicas se revezam entre quem pediu (ver fila-justa.js)
//   votacao   -> com mais de 2 pessoas na call, pular precisa da maioria (ver votacao.js)
//   radio     -> quando a fila acaba, o bot continua com músicas parecidas (ver radio.js)
export const MODOS = {
  filaJusta: { nome: 'Fila justa', padrao: true },
  votacao: { nome: 'Votação pra pular', padrao: true },
  radio: { nome: 'Modo rádio', padrao: false },
};

// ARQUIVO_PREFERENCIAS: só pros testes usarem outro arquivo
const ARQUIVO =
  process.env.ARQUIVO_PREFERENCIAS ?? fileURLToPath(new URL('../dados/preferencias.json', import.meta.url));

// guildId -> { filaJusta, votacao, radio } (só o que foi mudado; o resto vale o padrão)
const salvas = carregar();

// Arquivo que não existe (primeira vez) ou estragado: todo mundo começa no padrão.
function carregar() {
  if (!existsSync(ARQUIVO)) return {};
  try {
    const lido = JSON.parse(readFileSync(ARQUIVO, 'utf8'));
    return lido && typeof lido === 'object' && !Array.isArray(lido) ? lido : {};
  } catch (erro) {
    console.warn(`Não consegui ler ${ARQUIVO} (${erro.message}): os modos voltam ao padrão`);
    return {};
  }
}

// grava num arquivo temporário e troca (mesmo cuidado do sessoes.js)
function salvar() {
  try {
    mkdirSync(dirname(ARQUIVO), { recursive: true });
    writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify(salvas, null, 2));
    renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
  } catch (erro) {
    console.error(`Não consegui salvar os modos em ${ARQUIVO}:`, erro.message);
  }
}

// Os modos de um servidor: { filaJusta: true, votacao: true, radio: false }
export function lerModos(guildId) {
  const doServidor = salvas[guildId] ?? {};
  return Object.fromEntries(
    Object.entries(MODOS).map(([modo, { padrao }]) => [
      modo,
      typeof doServidor[modo] === 'boolean' ? doServidor[modo] : padrao,
    ]),
  );
}

// Liga ou desliga um modo. Devolve os modos do servidor depois da mudança.
// Lança um Error comum se o modo não existir ou o valor não for true/false (quem chama valida
// antes e mostra a mensagem certa pro usuário).
export function mudarModo(guildId, modo, ligado) {
  if (!Object.hasOwn(MODOS, modo)) throw new Error(`Modo desconhecido: ${modo}`);
  if (typeof ligado !== 'boolean') throw new Error('O modo precisa ser ligado (true) ou desligado (false)');
  salvas[guildId] = { ...salvas[guildId], [modo]: ligado };
  salvar();
  return lerModos(guildId);
}
