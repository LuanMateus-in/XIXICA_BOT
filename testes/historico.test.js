import './ambiente.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import {
  acharNoHistorico, contou, idsRecentes, registrarFim, registrarInicio, resumirHistorico,
} from '../src/historico.js';
import { QUEM_RADIO } from '../src/musica.js';
import { ANA, BIA, criarTrack } from './ajudas.js';

let proximoServidor = 1;
const novoServidor = () => `historico-${proximoServidor++}`;

// uma música como sai da fila do bot: com o uid da entrada
let proximoUid = 1;
function entrada(nome, quem = ANA, extras) {
  return { ...criarTrack(nome, quem, extras), userData: { uid: `uid-${proximoUid++}` } };
}

// toca uma música do começo ao fim (ou até onde ouviu) e devolve a entrada do histórico
function tocar(guildId, track, { fim = 'completa', ouviu = 180_000, sessao = 's1' } = {}) {
  registrarInicio(guildId, track, sessao);
  return registrarFim(guildId, track.userData.uid, { fim, ouviu });
}

describe('contou', () => {
  const base = { musica: { duracao: 180_000, aoVivo: false } };
  test('inteira, 30 segundos ou metade da música contam; pular no começo não', () => {
    assert.equal(contou({ ...base, fim: 'completa', ouviu: null }), true);
    assert.equal(contou({ ...base, fim: 'pulada', ouviu: 30_000 }), true);
    assert.equal(contou({ ...base, fim: 'pulada', ouviu: 5_000 }), false);
    assert.equal(contou({ ...base, fim: 'interrompida', ouviu: null }), false);
    // música curta: metade dela basta
    assert.equal(contou({ musica: { duracao: 40_000, aoVivo: false }, fim: 'pulada', ouviu: 20_000 }), true);
  });
});

describe('registrar', () => {
  test('começo e fim viram uma entrada, salva no arquivo', () => {
    const guildId = novoServidor();
    const salva = tocar(guildId, entrada('Uma'), { fim: 'pulada', ouviu: 42_000 });
    assert.equal(salva.fim, 'pulada');
    assert.equal(salva.ouviu, 42_000);
    assert.equal(salva.pedidoPor.nome, 'Ana');

    const arquivo = JSON.parse(readFileSync(process.env.ARQUIVO_HISTORICO, 'utf8'));
    assert.equal(arquivo[guildId].length, 1);
  });

  test('o tempo ouvido nunca passa da duração da música', () => {
    const salva = tocar(novoServidor(), entrada('Curta'), { ouviu: 999_999 });
    assert.equal(salva.ouviu, 180_000);
  });

  test('com o repetir, o mesmo uid toca várias vezes: cada vez fecha a sua entrada', () => {
    const guildId = novoServidor();
    const track = entrada('Repetida');
    tocar(guildId, track);
    registrarInicio(guildId, track, 's1');
    assert.notEqual(registrarFim(guildId, track.userData.uid, { fim: 'completa', ouviu: 180_000 }), null);
    assert.equal(registrarFim(guildId, track.userData.uid, { fim: 'completa', ouviu: 1 }), null);
  });
});

describe('resumirHistorico', () => {
  test('mais tocadas, quem mais pediu e o tempo total', () => {
    const guildId = novoServidor();
    const hit = (quem) => entrada('Hit', quem);
    tocar(guildId, hit(ANA));
    tocar(guildId, hit(BIA));
    tocar(guildId, entrada('Outra', BIA));
    tocar(guildId, entrada('Pulada', ANA), { fim: 'pulada', ouviu: 3_000 });

    const resumo = resumirHistorico(guildId);
    assert.equal(resumo.musicas, 3); // a pulada não conta
    assert.equal(resumo.tempo, 3 * 180_000);
    assert.equal(resumo.maisTocadas[0].musica.titulo, 'Hit');
    assert.equal(resumo.maisTocadas[0].vezes, 2);
    assert.deepEqual(resumo.quemMaisPediu.map((p) => [p.nome, p.musicas]), [['Bia', 2], ['Ana', 1]]);
    // a pulada aparece nos recentes, marcada como não contada (a mais nova vem primeiro)
    assert.equal(resumo.recentes[0].musica.titulo, 'Pulada');
    assert.equal(resumo.recentes[0].contou, false);
  });

  test('a rádio não entra no ranking de quem mais pediu', () => {
    const guildId = novoServidor();
    tocar(guildId, entrada('DaRadio', QUEM_RADIO));
    const resumo = resumirHistorico(guildId, { idRadio: QUEM_RADIO.id });
    assert.equal(resumo.musicas, 1);
    assert.deepEqual(resumo.quemMaisPediu, []);
    assert.equal(resumo.recentes[0].daRadio, true);
  });

  test('"esta call" separa por sessão; "tudo" junta', () => {
    const guildId = novoServidor();
    tocar(guildId, entrada('Ontem'), { sessao: 'velha' });
    tocar(guildId, entrada('Hoje'), { sessao: 'nova' });
    assert.deepEqual(resumirHistorico(guildId, { sessao: 'velha' }).recentes.map((r) => r.musica.titulo), ['Ontem']);
    // sem sessão (bot fora da call): a última call que teve música
    assert.deepEqual(resumirHistorico(guildId).recentes.map((r) => r.musica.titulo), ['Hoje']);
    assert.equal(resumirHistorico(guildId, { periodo: 'tudo' }).musicas, 2);
  });

  test('servidor sem histórico: tudo vazio, sem erro', () => {
    const resumo = resumirHistorico(novoServidor(), { periodo: 'semana' });
    assert.deepEqual(
      { musicas: resumo.musicas, maisTocadas: resumo.maisTocadas, recentes: resumo.recentes },
      { musicas: 0, maisTocadas: [], recentes: [] },
    );
  });
});

describe('acharNoHistorico e idsRecentes', () => {
  test('acha a entrada pelo código e lista os ids que tocaram', () => {
    const guildId = novoServidor();
    const salva = tocar(guildId, entrada('Achavel'));
    assert.equal(acharNoHistorico(guildId, salva.id).musica.titulo, 'Achavel');
    assert.equal(acharNoHistorico(guildId, 'nao-existe'), null);
    assert.deepEqual([...idsRecentes(guildId)], ['id-Achavel']);
  });
});
