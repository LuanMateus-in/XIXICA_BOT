import './ambiente.js';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, test } from 'node:test';
import { aplicarModo, ligarEventos } from '../src/eventos.js';
import { resumirHistorico } from '../src/historico.js';
import { QUEM_RADIO, adicionar } from '../src/musica.js';
import { lerModos, mudarModo } from '../src/preferencias.js';
import { ANA, BIA, achouPlaylist, criarPlayer, criarTrack, titulos } from './ajudas.js';

// Um LavalinkManager de mentira: só os eventos e o getPlayer. Guarda o que os eventos pediram
// ao "index.js" (notificar, avisar, sair da call).
function montar(player, ouvintes = [ANA.id]) {
  const lavalink = new EventEmitter();
  lavalink.getPlayer = (guildId) => (guildId === player.guildId ? player : undefined);
  const chamadas = { notificar: 0, avisos: [], semMusica: 0 };
  ligarEventos(lavalink, {
    notificar: () => chamadas.notificar++,
    avisar: (_guildId, texto) => chamadas.avisos.push(texto),
    ouvintes: () => ouvintes,
    aoFicarSemMusica: () => chamadas.semMusica++,
  });
  return { lavalink, chamadas };
}

// os ouvintes dos eventos são async: espera tudo o que eles puseram na fila de tarefas
const terminar = () => new Promise((resolve) => setImmediate(resolve));

describe('eventos do player', () => {
  test('uma música do começo ao fim vira uma entrada completa no histórico', async () => {
    const player = criarPlayer();
    const { lavalink, chamadas } = montar(player);
    await adicionar(player, criarTrack('Inteira'));

    lavalink.emit('trackStart', player, player.queue.current);
    await terminar();
    assert.equal(chamadas.notificar, 1);
    assert.ok(player.getData('sessao'));

    lavalink.emit('queueEnd', player, player.queue.current, { reason: 'finished' });
    await terminar();
    const resumo = resumirHistorico(player.guildId, { sessao: player.getData('sessao') });
    assert.equal(resumo.recentes[0].musica.titulo, 'Inteira');
    assert.equal(resumo.recentes[0].fim, 'completa');
    // sem a rádio, a fila acabou de verdade: o index.js agenda a saída
    assert.equal(chamadas.semMusica, 1);
  });

  test('pulada: o fim fica "pulada" e o tempo ouvido não conta a pausa', async () => {
    const player = criarPlayer();
    const { lavalink } = montar(player);
    await adicionar(player, criarTrack('Pulada'));
    const track = player.queue.current;
    lavalink.emit('trackStart', player, track);
    lavalink.emit('playerPaused', player);
    const ouvindo = player.getData('ouvindo');
    assert.equal(ouvindo.desde, null);

    lavalink.emit('trackEnd', player, track, { reason: 'stopped' });
    await terminar();
    const [entrada] = resumirHistorico(player.guildId, { periodo: 'tudo' }).recentes;
    assert.equal(entrada.fim, 'pulada');
    assert.equal(entrada.contou, false);
  });

  test('a fila acabou com a rádio ligada: a rádio assume e o bot não sai', async () => {
    const player = criarPlayer({ buscas: [achouPlaylist([criarTrack('DoMix', QUEM_RADIO)], 'Mix')] });
    mudarModo(player.guildId, 'radio', true);
    const { lavalink, chamadas } = montar(player);
    const ultima = criarTrack('Ultima');

    lavalink.emit('queueEnd', player, ultima, { reason: 'finished' });
    await terminar();
    assert.equal(player.queue.current.info.title, 'DoMix');
    assert.equal(chamadas.semMusica, 0);
    assert.equal(player.getData('ultima'), ultima);
  });

  test('a fila acabou com a rádio ligada mas ninguém na call: sai como sempre', async () => {
    const player = criarPlayer();
    mudarModo(player.guildId, 'radio', true);
    const { lavalink, chamadas } = montar(player, []);
    lavalink.emit('queueEnd', player, criarTrack('Ultima'), { reason: 'finished' });
    await terminar();
    assert.equal(chamadas.semMusica, 1);
  });

  test('erro ao tocar: vira aviso no painel', async (t) => {
    t.mock.method(console, 'error', () => {});
    const player = criarPlayer();
    const { lavalink, chamadas } = montar(player);
    lavalink.emit('trackError', player, criarTrack('Quebrada'), { exception: {} });
    assert.deepEqual(chamadas.avisos, ['Não consegui tocar "Quebrada"']);
  });
});

describe('aplicarModo', () => {
  test('ligar a fila justa reorganiza a fila que já existe', async () => {
    const player = criarPlayer();
    mudarModo(player.guildId, 'filaJusta', false);
    const { lavalink } = montar(player);
    for (const [nome, quem] of [['A1', ANA], ['A2', ANA], ['A3', ANA], ['B1', BIA]]) {
      await adicionar(player, criarTrack(nome, quem));
    }
    assert.deepEqual(titulos(player.queue.tracks), ['A2', 'A3', 'B1']);

    const modos = await aplicarModo(lavalink, player.guildId, 'filaJusta', true, [ANA.id]);
    assert.equal(modos.filaJusta, true);
    // a Ana está tocando (A1): a Bia vem antes
    assert.deepEqual(titulos(player.queue.tracks), ['B1', 'A2', 'A3']);
  });

  test('ligar a rádio com o bot parado na call começa na hora', async () => {
    const player = criarPlayer({ buscas: [achouPlaylist([criarTrack('DoMix', QUEM_RADIO)], 'Mix')] });
    player.setData('ultima', criarTrack('Antes'));
    const { lavalink } = montar(player);
    await aplicarModo(lavalink, player.guildId, 'radio', true, [ANA.id]);
    assert.equal(player.queue.current.info.title, 'DoMix');
  });

  test('desligar a votação apaga os votos em andamento', async () => {
    const player = criarPlayer();
    player.setData('votacao', { uid: 'x', votos: new Set(['a']) });
    const { lavalink } = montar(player);
    await aplicarModo(lavalink, player.guildId, 'votacao', false, []);
    assert.equal(player.getData('votacao'), undefined);
    assert.equal(lerModos(player.guildId).votacao, false);
  });

  test('sem o bot na call, só guarda a preferência', async () => {
    const player = criarPlayer();
    const { lavalink } = montar(player);
    const modos = await aplicarModo(lavalink, 'outro-servidor', 'radio', true, []);
    assert.equal(modos.radio, true);
  });
});
