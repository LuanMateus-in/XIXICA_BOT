import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { registrarInicio } from '../src/historico.js';
import { QUEM_RADIO } from '../src/musica.js';
import { mudarModo } from '../src/preferencias.js';
import { tocarRadio } from '../src/radio.js';
import { ANA, achou, achouPlaylist, criarPlayer, criarTrack, titulos } from './ajudas.js';

// um player com a rádio ligada; buscas = as respostas do YouTube, em ordem
function playerComRadio(buscas) {
  const player = criarPlayer({ buscas });
  mudarModo(player.guildId, 'radio', true);
  return player;
}

const semente = criarTrack('Semente', ANA);
const mixDe = (nomes, extras) => achouPlaylist(nomes.map((nome) => criarTrack(nome, QUEM_RADIO, extras?.[nome])), 'Mix');
const ouvintes = [ANA.id];

describe('tocarRadio', () => {
  test('desligada, ou sem ninguém na call: não toca nada', async () => {
    const player = criarPlayer();
    assert.equal(await tocarRadio(player, semente, ouvintes), null);
    mudarModo(player.guildId, 'radio', true);
    assert.equal(await tocarRadio(player, semente, []), null);
    assert.equal(player.chamadas.search.length, 0);
  });

  test('carrega o mix da última música e toca a primeira que serve', async () => {
    const player = playerComRadio([mixDe(['Semente', 'Live', 'Longa', 'Boa', 'Outra'], {
      Live: { isStream: true },
      Longa: { duration: 60 * 60 * 1000 },
    })]);
    const tocada = await tocarRadio(player, semente, ouvintes);

    assert.equal(tocada.titulo, 'Boa');
    assert.equal(tocada.daRadio, true);
    assert.equal(player.queue.current.info.title, 'Boa');
    assert.deepEqual(player.chamadas.search, [{ query: 'https://www.youtube.com/watch?v=id-Semente&list=RDid-Semente' }]);
    // o resto do mix fica guardado pra próxima
    assert.deepEqual(titulos(player.getData('radio')), ['Outra']);
  });

  test('na mesma estação, usa as guardadas sem perguntar ao YouTube', async () => {
    const player = playerComRadio([mixDe(['A', 'B', 'C'])]);
    const primeira = await tocarRadio(player, semente, ouvintes);
    player.queue.current = null; // a música da rádio acabou
    const daRadio = { ...criarTrack(primeira.titulo, QUEM_RADIO) };
    const segunda = await tocarRadio(player, daRadio, ouvintes);
    assert.equal(segunda.titulo, 'B');
    assert.equal(player.chamadas.search.length, 1);
  });

  test('não repete o que tocou há pouco (pelo histórico)', async () => {
    const player = playerComRadio([mixDe(['JaTocou', 'Nova'])]);
    registrarInicio(player.guildId, { ...criarTrack('JaTocou'), userData: { uid: 'x' } }, 's');
    assert.equal((await tocarRadio(player, semente, ouvintes)).titulo, 'Nova');
  });

  test('música de fora do YouTube: acha a versão do YouTube pelo nome', async () => {
    const player = playerComRadio([achou([criarTrack('NoYoutube')]), mixDe(['Parecida'])]);
    const doSoundcloud = criarTrack('Som', ANA, { sourceName: 'soundcloud' });
    assert.equal((await tocarRadio(player, doSoundcloud, ouvintes)).titulo, 'Parecida');
    assert.equal(player.chamadas.search[0].source, 'ytsearch');
  });

  test('o YouTube falhou: a rádio desiste sem derrubar nada', async (t) => {
    t.mock.method(console, 'error', () => {});
    const player = playerComRadio(() => {
      throw new Error('YouTube fora do ar');
    });
    assert.equal(await tocarRadio(player, semente, ouvintes), null);
  });

  test('mix sem nada que sirva: null', async () => {
    const player = playerComRadio([mixDe(['Semente'])]);
    assert.equal(await tocarRadio(player, semente, ouvintes), null);
  });
});
