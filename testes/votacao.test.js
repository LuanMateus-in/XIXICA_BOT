import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ErroMusica, QUEM_RADIO, adicionar } from '../src/musica.js';
import { mudarModo } from '../src/preferencias.js';
import { estadoDaVotacao, maioria, pedirPulo, revisarVotacao } from '../src/votacao.js';
import { ANA, BIA, CAIO, DUDA, criarPlayer, criarTrack } from './ajudas.js';

// Um player tocando a música da Ana, com mais duas na fila (da Bia), pra sempre ter o que pular.
async function tocando(dono = ANA) {
  const player = criarPlayer();
  await adicionar(player, criarTrack('Atual', dono));
  await adicionar(player, criarTrack('Proxima1', BIA));
  await adicionar(player, criarTrack('Proxima2', BIA));
  return player;
}

const uidAtual = (player) => player.queue.current.userData.uid;
const todos = [ANA.id, BIA.id, CAIO.id, DUDA.id];

describe('maioria', () => {
  test('mais da metade dos ouvintes', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(maioria), [1, 2, 2, 3, 3, 4]);
  });
});

describe('pedirPulo', () => {
  test('com 1 ou 2 pessoas na call, pula direto', async () => {
    const player = await tocando();
    const resultado = await pedirPulo(player, BIA.id, [ANA.id, BIA.id]);
    assert.equal(resultado.pulou, true);
    assert.equal(resultado.musica.titulo, 'Atual');
    assert.equal(player.chamadas.skip, 1);
  });

  test('com 4 na call, um pedido vira voto e o 3º voto pula', async () => {
    const player = await tocando();
    const primeiro = await pedirPulo(player, BIA.id, todos);
    assert.deepEqual(
      { pulou: primeiro.pulou, votos: primeiro.votos, necessarios: primeiro.necessarios },
      { pulou: false, votos: 1, necessarios: 3 },
    );
    assert.equal((await pedirPulo(player, CAIO.id, todos)).votos, 2);
    assert.equal(player.chamadas.skip, 0);

    const terceiro = await pedirPulo(player, DUDA.id, todos);
    assert.equal(terceiro.pulou, true);
    assert.equal(player.chamadas.skip, 1);
  });

  test('votar de novo não conta duas vezes', async () => {
    const player = await tocando();
    await pedirPulo(player, BIA.id, todos);
    const denovo = await pedirPulo(player, BIA.id, todos);
    assert.equal(denovo.jaTinhaVotado, true);
    assert.equal(denovo.votos, 1);
  });

  test('quem pediu a música pula direto, mesmo com a call cheia', async () => {
    const player = await tocando(ANA);
    assert.equal((await pedirPulo(player, ANA.id, todos)).pulou, true);
  });

  test('música da rádio pula direto (ninguém pediu)', async () => {
    const player = await tocando(QUEM_RADIO);
    assert.equal((await pedirPulo(player, BIA.id, todos)).pulou, true);
  });

  test('com a votação desligada, qualquer um pula direto', async () => {
    const player = await tocando();
    mudarModo(player.guildId, 'votacao', false);
    assert.equal((await pedirPulo(player, BIA.id, todos)).pulou, true);
  });

  test('com a votação ligada, quem não está na call não vota', async () => {
    const player = await tocando();
    await assert.rejects(
      pedirPulo(player, 'u-de-fora', todos),
      (erro) => erro instanceof ErroMusica && erro.message.includes('Entre na call'),
    );
  });

  test('os votos são da música: a próxima começa do zero', async () => {
    const player = await tocando();
    await pedirPulo(player, BIA.id, todos);
    await pedirPulo(player, ANA.id, todos); // a Ana é a dona: pula direto
    assert.equal(estadoDaVotacao(player, todos), null);
    assert.equal((await pedirPulo(player, CAIO.id, todos)).votos, 1);
  });

  test('tela desatualizada (uid de outra música): recusa', async () => {
    const player = await tocando();
    await assert.rejects(pedirPulo(player, BIA.id, todos, 'uid-velho'), ErroMusica);
  });

  test('pedido atrasado não pula a música seguinte', async () => {
    const player = await tocando();
    // no bot de verdade a música só troca um instante depois do skip: aqui o skip só conta
    player.skip = async function () {
      this.chamadas.skip++;
    };
    const uid = uidAtual(player);
    await pedirPulo(player, ANA.id, todos, uid); // a dona pula
    const atrasado = await pedirPulo(player, BIA.id, [ANA.id, BIA.id], uid);
    assert.equal(atrasado.pulou, true);
    assert.equal(player.chamadas.skip, 1);
  });
});

describe('revisarVotacao', () => {
  test('quem saiu leva o voto junto', async () => {
    const player = await tocando();
    await pedirPulo(player, BIA.id, todos);
    await pedirPulo(player, CAIO.id, todos);
    assert.deepEqual(estadoDaVotacao(player, [ANA.id, BIA.id, DUDA.id]), { votos: [BIA.id], necessarios: 2 });
  });

  test('alguém sai e os votos de quem ficou já bastam: pula', async () => {
    const player = await tocando();
    await pedirPulo(player, BIA.id, todos);
    await pedirPulo(player, CAIO.id, todos); // 2 de 3
    // a Duda saiu: 3 pessoas, 2 votos bastam
    const pulada = await revisarVotacao(player, [ANA.id, BIA.id, CAIO.id]);
    assert.equal(pulada.titulo, 'Atual');
    assert.equal(player.chamadas.skip, 1);
  });

  test('ainda faltam votos: nada acontece', async () => {
    const player = await tocando();
    await pedirPulo(player, BIA.id, todos);
    assert.equal(await revisarVotacao(player, [ANA.id, BIA.id, CAIO.id]), null);
    assert.equal(player.chamadas.skip, 0);
  });

  test('sem votação em andamento, ou sem ninguém na call: nada acontece', async () => {
    const player = await tocando();
    assert.equal(await revisarVotacao(player, todos), null);
    await pedirPulo(player, BIA.id, todos);
    assert.equal(await revisarVotacao(player, []), null);
  });
});
