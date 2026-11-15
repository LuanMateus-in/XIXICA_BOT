// Histórico: tudo o que o bot tocou, por servidor do Discord. É dele que saem a
// "Retrospectiva" do painel, o /historico, o "tocar de novo" e a memória do modo rádio
// (pra não repetir música).
// Fica em dados/historico.json (fora do git). Não importa nada do projeto: quem alimenta é
// o eventos.js, com os eventos do player.
//
// Cada música tocada vira uma entrada:
//   { id, uid, sessao, quando, fim, ouviu, musica: {...}, pedidoPor: { id, nome } }
//   id      -> o código desta entrada (o "tocar de novo" aponta pra ele)
//   uid     -> o uid da entrada da fila (ver musica.js): é por ele que o fim acha o começo
//   sessao  -> de qual "call" foi: cada vez que o bot entra numa call é uma sessão nova
//   quando  -> quando começou a tocar (milissegundos)
//   fim     -> null (ainda tocando), 'completa', 'pulada', 'erro' ou 'interrompida'
//   ouviu   -> quanto tempo tocou de verdade, em ms (pausas não contam); null se não deu pra saber
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// ARQUIVO_HISTORICO: só pros testes usarem outro arquivo
const ARQUIVO =
  process.env.ARQUIVO_HISTORICO ?? fileURLToPath(new URL('../dados/historico.json', import.meta.url));

// Quantas entradas guardar por servidor (as mais antigas saem). ~3000 músicas são uns 6 meses
// de uso pesado e mantêm o arquivo perto de 1 MB.
const MAX_POR_SERVIDOR = 3000;
// Uma música "contou" (entra nas mais tocadas) se tocou inteira, ou por 30 segundos, ou por
// metade dela. Pulou nos primeiros segundos: não contou.
const MINIMO_PRA_CONTAR = 30 * 1000;
const UMA_SEMANA = 7 * 24 * 60 * 60 * 1000;

// guildId -> [entradas], da mais antiga pra mais nova
const servidores = carregar();

// Arquivo que não existe (primeira vez) ou estragado: começa vazio, sem derrubar o bot.
// Entradas que ficaram "tocando" (o bot foi fechado à força no meio da música) viram
// 'interrompida': não dá pra saber quanto tocaram.
function carregar() {
  if (!existsSync(ARQUIVO)) return {};
  try {
    const lido = JSON.parse(readFileSync(ARQUIVO, 'utf8'));
    if (!lido || typeof lido !== 'object' || Array.isArray(lido)) return {};
    for (const entradas of Object.values(lido)) {
      for (const entrada of entradas) if (entrada.fim === null) entrada.fim = 'interrompida';
    }
    return lido;
  } catch (erro) {
    console.warn(`Não consegui ler ${ARQUIVO} (${erro.message}): o histórico começa vazio`);
    return {};
  }
}

// grava num arquivo temporário e troca (mesmo cuidado do sessoes.js)
function salvar() {
  try {
    mkdirSync(dirname(ARQUIVO), { recursive: true });
    writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify(servidores));
    renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
  } catch (erro) {
    console.error(`Não consegui salvar o histórico em ${ARQUIVO}:`, erro.message);
  }
}

// Uma música começou a tocar. track é a da lib (com requester e userData.uid).
export function registrarInicio(guildId, track, sessao) {
  const entrada = {
    id: randomUUID(),
    uid: track.userData?.uid ?? null,
    sessao,
    quando: Date.now(),
    fim: null,
    ouviu: null,
    musica: {
      id: track.info.identifier,
      titulo: track.info.title,
      autor: track.info.author,
      capa: track.info.artworkUrl ?? null,
      duracao: track.info.duration,
      aoVivo: Boolean(track.info.isStream),
      uri: track.info.uri ?? null, // o link: é com ele que o "tocar de novo" busca a música
    },
    pedidoPor: { id: track.requester?.id ?? null, nome: track.requester?.username ?? 'desconhecido' },
  };
  const entradas = (servidores[guildId] ??= []);
  entradas.push(entrada);
  if (entradas.length > MAX_POR_SERVIDOR) entradas.splice(0, entradas.length - MAX_POR_SERVIDOR);
  salvar();
  return entrada;
}

// A música parou de tocar. Procura a entrada aberta mais recente com esse uid (com o repetir
// ligado, o mesmo uid toca várias vezes: cada vez é uma entrada).
//   fim: 'completa', 'pulada', 'erro' ou 'interrompida' · ouviu: ms tocados de verdade (ou null)
export function registrarFim(guildId, uid, { fim, ouviu = null }) {
  const entrada = (servidores[guildId] ?? []).findLast((e) => e.uid === uid && e.fim === null);
  if (!entrada) return null;
  entrada.fim = fim;
  // nunca mais que a própria música (o relógio pode passar um pouco da duração)
  const teto = entrada.musica.aoVivo ? Infinity : entrada.musica.duracao;
  entrada.ouviu = ouviu === null ? null : Math.max(0, Math.min(Math.round(ouviu), teto));
  salvar();
  return entrada;
}

// a música contou como "tocada"? (ver MINIMO_PRA_CONTAR)
export function contou(entrada) {
  if (entrada.fim === 'completa') return true;
  if (entrada.ouviu === null) return false;
  if (entrada.ouviu >= MINIMO_PRA_CONTAR) return true;
  return !entrada.musica.aoVivo && entrada.musica.duracao > 0 && entrada.ouviu >= entrada.musica.duracao / 2;
}

// quanto tempo de música uma entrada representa (pra somar "tempo de música")
function tempoDe(entrada) {
  if (entrada.ouviu !== null) return entrada.ouviu;
  return entrada.fim === 'completa' && !entrada.musica.aoVivo ? entrada.musica.duracao : 0;
}

// Os períodos da retrospectiva. 'call' = a sessão pedida (ou a última que teve música).
export const PERIODOS = ['call', 'semana', 'tudo'];

function entradasDoPeriodo(guildId, periodo, sessao) {
  const entradas = servidores[guildId] ?? [];
  if (periodo === 'tudo') return entradas;
  if (periodo === 'semana') return entradas.filter((e) => e.quando >= Date.now() - UMA_SEMANA);
  const qual = sessao ?? entradas.at(-1)?.sessao;
  return entradas.filter((e) => e.sessao === qual);
}

// Agrupa e devolve os maiores: [{ chave, itens: [entradas] }], do maior grupo pro menor
// (empate: o que tocou por último vem antes).
function ranking(entradas, chaveDe) {
  const grupos = new Map();
  for (const entrada of entradas) {
    const chave = chaveDe(entrada);
    if (chave === null) continue;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(entrada);
  }
  return [...grupos.values()].sort((a, b) => b.length - a.length || b.at(-1).quando - a.at(-1).quando);
}

// A retrospectiva de um período, com dados simples (o painel e o /historico só mostram):
//   { periodo, desde, musicas, tempo, maisTocadas, quemMaisPediu, recentes }
// Só entram nas contas as músicas que "contaram"; as puladas aparecem só nos recentes.
// idRadio: o "id" de quem pede as músicas do modo rádio, pra ele não entrar no ranking de pessoas.
export function resumirHistorico(guildId, { periodo = 'call', sessao, idRadio = 'radio' } = {}) {
  const entradas = entradasDoPeriodo(guildId, periodo, sessao);
  const tocadas = entradas.filter(contou);

  return {
    periodo,
    desde: entradas[0]?.quando ?? null,
    musicas: tocadas.length,
    tempo: tocadas.reduce((soma, e) => soma + tempoDe(e), 0),
    maisTocadas: ranking(tocadas, (e) => e.musica.id)
      .slice(0, 5)
      .map((grupo) => ({
        id: grupo.at(-1).id, // a entrada mais recente: é ela que o "tocar de novo" usa
        musica: grupo.at(-1).musica,
        vezes: grupo.length,
      })),
    quemMaisPediu: ranking(tocadas, (e) => (e.pedidoPor.id === idRadio ? null : e.pedidoPor.id))
      .slice(0, 5)
      .map((grupo) => ({
        nome: grupo.at(-1).pedidoPor.nome, // o apelido mais recente da pessoa
        musicas: grupo.length,
        tempo: grupo.reduce((soma, e) => soma + tempoDe(e), 0),
      })),
    recentes: entradas
      .slice(-25)
      .reverse()
      .map((e) => ({
        id: e.id,
        musica: e.musica,
        pedidoPor: e.pedidoPor.nome,
        daRadio: e.pedidoPor.id === idRadio,
        quando: e.quando,
        fim: e.fim,
        contou: contou(e),
      })),
  };
}

// uma entrada pelo código (pro "tocar de novo"), ou null
export function acharNoHistorico(guildId, id) {
  return (servidores[guildId] ?? []).find((e) => e.id === id) ?? null;
}

// os ids das últimas músicas que tocaram (pro modo rádio não repetir)
export function idsRecentes(guildId, quantas = 60) {
  return new Set((servidores[guildId] ?? []).slice(-quantas).map((e) => e.musica.id));
}
