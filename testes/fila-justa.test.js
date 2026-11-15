import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { anotarVez, cederVaga, intercalar, reorganizar } from '../src/fila-justa.js';
import { ANA, BIA, CAIO, criarPlayer, criarTrack, criarTracks, titulos } from './ajudas.js';

describe('intercalar (a conta da fila justa)', () => {
  test('reveza uma música de cada pessoa por rodada', () => {
    const fila = [...criarTracks(['A1', 'A2', 'A3'], ANA), ...criarTracks(['B1', 'B2'], BIA), criarTrack('C1', CAIO)];
    assert.deepEqual(titulos(intercalar(fila)), ['A1', 'B1', 'C1', 'A2', 'B2', 'A3']);
  });

  test('com uma pessoa só, a fila não muda', () => {
    const fila = criarTracks(['A1', 'A2', 'A3'], ANA);
    assert.deepEqual(titulos(intercalar(fila)), ['A1', 'A2', 'A3']);
  });

  test('a ordem das músicas de cada pessoa é mantida', () => {
    const fila = [criarTrack('B1', BIA), criarTrack('A1', ANA), criarTrack('B2', BIA), criarTrack('B3', BIA), criarTrack('A2', ANA)];
    const dasBia = titulos(intercalar(fila)).filter((t) => t.startsWith('B'));
    assert.deepEqual(dasBia, ['B1', 'B2', 'B3']);
  });

  test('quem nunca tocou vem primeiro; depois, quem tocou há mais tempo', () => {
    const fila = [...criarTracks(['A1', 'A2'], ANA), ...criarTracks(['B1', 'B2'], BIA), criarTrack('C1', CAIO)];
    // a Bia tocou antes da Ana; o Caio ainda não tocou nada
    const vez = [BIA.id, ANA.id];
    assert.deepEqual(titulos(intercalar(fila, vez)), ['C1', 'B1', 'A1', 'B2', 'A2']);
  });

  test('entre os que nunca tocaram, vale quem aparece primeiro na fila', () => {
    const fila = [criarTrack('C1', CAIO), criarTrack('B1', BIA), criarTrack('A1', ANA)];
    assert.deepEqual(titulos(intercalar(fila, [ANA.id])), ['C1', 'B1', 'A1']);
  });

  test('não perde nem duplica música', () => {
    const fila = [...criarTracks(['A1', 'A2', 'A3', 'A4'], ANA), criarTrack('B1', BIA)];
    const depois = intercalar(fila);
    assert.equal(depois.length, fila.length);
    assert.deepEqual(new Set(depois), new Set(fila));
  });

  test('fila vazia continua vazia', () => {
    assert.deepEqual(intercalar([]), []);
  });
});

describe('reorganizar (a fila justa no player)', () => {
  test('quem está tocando agora fica por último na vez', async () => {
    const player = criarPlayer();
    player.queue.current = criarTrack('A0', ANA);
    await player.queue.add([...criarTracks(['A1', 'A2'], ANA), criarTrack('B1', BIA)]);

    assert.equal(await reorganizar(player), true);
    assert.deepEqual(titulos(player.queue.tracks), ['B1', 'A1', 'A2']);
  });

  test('devolve false (e não mexe) quando a fila já está justa', async () => {
    const player = criarPlayer();
    await player.queue.add([criarTrack('A1', ANA), criarTrack('B1', BIA), criarTrack('A2', ANA)]);
    assert.equal(await reorganizar(player), false);
    assert.deepEqual(titulos(player.queue.tracks), ['A1', 'B1', 'A2']);
  });

  test('anotarVez não repete a pessoa: ela só vai pro fim da ordem', () => {
    const player = criarPlayer();
    anotarVez(player, criarTrack('A1', ANA));
    anotarVez(player, criarTrack('B1', BIA));
    anotarVez(player, criarTrack('A2', ANA));
    assert.deepEqual(player.getData('vez'), [BIA.id, ANA.id]);
  });

  // A propriedade que faz a fila justa não "pular" na cara de quem está olhando: uma fila já
  // justa continua justa conforme as músicas vão tocando. Se isto falhasse, as músicas
  // trocariam de lugar sozinhas a cada música nova.
  test('uma fila justa continua justa enquanto toca (200 filas sorteadas)', async () => {
    const pessoas = [ANA, BIA, CAIO];
    for (let rodada = 0; rodada < 200; rodada++) {
      const player = criarPlayer();
      const quantas = 1 + Math.floor(Math.random() * 12);
      const fila = Array.from({ length: quantas }, (_, i) =>
        criarTrack(`M${i}`, pessoas[Math.floor(Math.random() * pessoas.length)]),
      );
      await player.queue.add(fila);
      await reorganizar(player);

      while (player.queue.tracks.length > 0) {
        // a próxima começa a tocar, como no bot (trackStart)
        player.queue.current = player.queue.tracks.shift();
        anotarVez(player, player.queue.current);
        const antes = titulos(player.queue.tracks);
        assert.equal(await reorganizar(player), false, `a fila mudou sozinha: ${antes} -> ${titulos(player.queue.tracks)}`);
      }
    }
  });
});

describe('cederVaga (fila cheia no modo justo)', () => {
  test('quem tem mais músicas cede a última pra quem tem menos', async () => {
    const player = criarPlayer();
    await player.queue.add([...criarTracks(['A1', 'A2', 'A3'], ANA), criarTrack('B1', BIA)]);

    const saiu = await cederVaga(player, CAIO.id);
    assert.equal(saiu.info.title, 'A3');
    assert.deepEqual(titulos(player.queue.tracks), ['A1', 'A2', 'B1']);
  });

  test('não cede pra quem já tem tantas músicas quanto o maior', async () => {
    const player = criarPlayer();
    await player.queue.add([...criarTracks(['A1', 'A2'], ANA), ...criarTracks(['B1', 'B2'], BIA)]);
    assert.equal(await cederVaga(player, ANA.id), null);
    assert.equal(player.queue.tracks.length, 4);
  });

  test('fila vazia: não tem o que ceder', async () => {
    assert.equal(await cederVaga(criarPlayer(), ANA.id), null);
  });
});
