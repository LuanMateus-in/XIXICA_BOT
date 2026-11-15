import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  ErroMusica, MAX_FILA, MAX_POR_PLAYLIST, QUEM_RADIO, adicionar, adicionarVarias, buscar, continuar,
  embaralhar, listarFila, mensagemDeErro, mover, pausar, posicionar, pular, remover, repetir, resumirMusica,
} from '../src/musica.js';
import { mudarModo } from '../src/preferencias.js';
import {
  ANA, BIA, CAIO, achou, achouPlaylist, criarPlayer, criarTrack, criarTracks, deuErro, naoAchou, titulos,
} from './ajudas.js';

// um player com a fila justa desligada: a fila fica na ordem de chegada (como era antes do modo existir)
function playerSemFilaJusta(opcoes) {
  const player = criarPlayer(opcoes);
  mudarModo(player.guildId, 'filaJusta', false);
  return player;
}

// espera um ErroMusica com um trecho da mensagem (a mensagem é o que o usuário vê)
const erroMusica = (trecho) => (erro) => erro instanceof ErroMusica && erro.message.includes(trecho);

describe('buscar', () => {
  test('texto: devolve até 10 resultados', async () => {
    const player = criarPlayer({ buscas: [achou(criarTracks(Array.from({ length: 15 }, (_, i) => `R${i}`)))] });
    const resultado = await buscar(player, 'queen', ANA);
    assert.equal(resultado.tipo, 'busca');
    assert.equal(resultado.tracks.length, 10);
    assert.deepEqual(player.chamadas.search, [{ query: 'queen', source: 'ytsearch' }]);
  });

  test('link de playlist: devolve todas as faixas, o nome e a selecionada', async () => {
    const faixas = criarTracks(['P1', 'P2', 'P3']);
    const player = criarPlayer({ buscas: [achouPlaylist(faixas, 'Rock', faixas[1])] });
    const resultado = await buscar(player, 'https://youtube.com/watch?v=x&list=y', ANA);
    assert.equal(resultado.tipo, 'playlist');
    assert.equal(resultado.nome, 'Rock');
    assert.equal(resultado.tracks.length, 3);
    assert.equal(resultado.selecionada, faixas[1]);
  });

  test('sem resultado: erro com o texto buscado', async () => {
    const player = criarPlayer({ buscas: [naoAchou()] });
    await assert.rejects(buscar(player, 'xyzzy', ANA), erroMusica('Não encontrei nada para "xyzzy"'));
  });

  test('o YouTube falhou: erro diferente do "não encontrei"', async (t) => {
    t.mock.method(console, 'error', () => {});
    const player = criarPlayer({ buscas: [deuErro()] });
    await assert.rejects(buscar(player, 'queen', ANA), erroMusica('O YouTube recusou a busca'));
  });

  test('link do Spotify com o Spotify desligado: avisa sem nem buscar', async () => {
    const player = criarPlayer();
    for (const link of ['https://open.spotify.com/playlist/abc', 'https://open.spotify.com/intl-pt/track/abc', 'spotify:playlist:abc']) {
      await assert.rejects(buscar(player, link, ANA), erroMusica('não está com o Spotify ligado'));
    }
    assert.equal(player.chamadas.search.length, 0);
  });

  test('link do Spotify com o Spotify ligado: busca normalmente', async () => {
    const player = criarPlayer({ fontes: ['youtube', 'spotify'], buscas: [achouPlaylist(criarTracks(['S1', 'S2']), 'Do Spotify')] });
    const resultado = await buscar(player, 'https://open.spotify.com/playlist/abc', ANA);
    assert.equal(resultado.tipo, 'playlist');
  });

  test('playlist feita pelo próprio Spotify: mensagem específica', async (t) => {
    t.mock.method(console, 'error', () => {});
    const erro = deuErro('Caused by: Spotify generated playlists are no longer accessible via anonymous tokens.');
    const player = criarPlayer({ fontes: ['spotify'], buscas: [erro] });
    await assert.rejects(buscar(player, 'https://open.spotify.com/playlist/37i9', ANA), erroMusica('feitas pelo próprio Spotify'));
  });
});

describe('adicionar', () => {
  test('com o bot parado, a música começa a tocar na hora (posicao 0)', async () => {
    const player = criarPlayer();
    const musica = await adicionar(player, criarTrack('A1'));
    assert.equal(musica.posicao, 0);
    assert.equal(player.queue.current.info.title, 'A1');
    assert.equal(player.chamadas.play, 1);
  });

  test('com música tocando, vai pra fila e NÃO chama play de novo', async () => {
    const player = criarPlayer();
    await adicionar(player, criarTrack('A1'));
    const segunda = await adicionar(player, criarTrack('A2'));
    assert.equal(segunda.posicao, 1);
    assert.equal(player.chamadas.play, 1);
    assert.deepEqual(titulos(player.queue.tracks), ['A2']);
  });

  test('a mesma música duas vezes vira duas entradas, com uids diferentes', async () => {
    const player = criarPlayer();
    const track = criarTrack('A1');
    await adicionar(player, criarTrack('A0'));
    const um = await adicionar(player, track);
    const dois = await adicionar(player, track);
    assert.notEqual(um.uid, dois.uid);
    assert.equal(track.userData, undefined, 'a track original (guardada na busca) não pode ser alterada');
  });

  test('fila cheia (sem fila justa): recusa', async () => {
    const player = playerSemFilaJusta();
    player.queue.current = criarTrack('A0');
    await player.queue.add(criarTracks(Array.from({ length: MAX_FILA }, (_, i) => `M${i}`)));
    await assert.rejects(adicionar(player, criarTrack('extra')), erroMusica('A fila está cheia'));
  });
});

describe('adicionarVarias (playlist)', () => {
  test('corta em MAX_POR_PLAYLIST e diz quantas a playlist tinha', async () => {
    const player = criarPlayer();
    const resultado = await adicionarVarias(player, criarTracks(Array.from({ length: 130 }, (_, i) => `P${i}`)));
    assert.deepEqual(resultado, { adicionadas: MAX_POR_PLAYLIST, total: 130 });
    // a primeira começou a tocar; as outras 99 estão na fila
    assert.equal(player.queue.tracks.length, MAX_POR_PLAYLIST - 1);
  });

  test('respeita o espaço que sobra na fila', async () => {
    const player = criarPlayer();
    player.queue.current = criarTrack('A0');
    await player.queue.add(criarTracks(Array.from({ length: MAX_FILA - 5 }, (_, i) => `M${i}`)));
    const resultado = await adicionarVarias(player, criarTracks(Array.from({ length: 30 }, (_, i) => `P${i}`)));
    assert.deepEqual(resultado, { adicionadas: 5, total: 30 });
    assert.equal(player.queue.tracks.length, MAX_FILA);
  });

  test('fila cheia: recusa', async () => {
    const player = criarPlayer();
    player.queue.current = criarTrack('A0');
    await player.queue.add(criarTracks(Array.from({ length: MAX_FILA }, (_, i) => `M${i}`)));
    await assert.rejects(adicionarVarias(player, criarTracks(['P1'])), erroMusica('A fila está cheia'));
  });
});

describe('pular', () => {
  test('com próxima na fila: usa o skip e devolve a música pulada', async () => {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A1', 'A2']));
    const pulada = await pular(player);
    assert.equal(pulada.titulo, 'A1');
    assert.equal(player.chamadas.skip, 1);
    assert.equal(player.queue.current.info.title, 'A2');
  });

  test('na última música: para de tocar em vez de dar erro (o skip da lib lança com a fila vazia)', async () => {
    const player = criarPlayer();
    await adicionar(player, criarTrack('A1'));
    await pular(player);
    assert.equal(player.chamadas.skip, 0);
    assert.equal(player.chamadas.stopPlaying, 1);
  });

  test('sem nada tocando: erro', async () => {
    await assert.rejects(pular(criarPlayer()), erroMusica('Não tem nada tocando'));
  });

  test('a tela de quem pediu está desatualizada (uid de outra música): recusa e não pula', async () => {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A1', 'A2']));
    await assert.rejects(pular(player, 'uid-de-outra-musica'), erroMusica('A fila mudou'));
    assert.equal(player.chamadas.skip, 0);
  });
});

describe('remover', () => {
  async function comFila() {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A0', 'A1', 'A2', 'A3']));
    return player; // tocando A0; fila: A1, A2, A3
  }

  test('tira a música da posição (começa em 0)', async () => {
    const player = await comFila();
    const removida = await remover(player, 1);
    assert.equal(removida.titulo, 'A2');
    assert.deepEqual(titulos(player.queue.tracks), ['A1', 'A3']);
  });

  test('posição que não existe: diz quantas músicas a fila tem', async () => {
    const player = await comFila();
    for (const posicao of [-1, 3, 1.5, NaN]) {
      await assert.rejects(remover(player, posicao), erroMusica('a fila tem 3 música(s)'));
    }
  });

  test('fila vazia: mensagem própria', async () => {
    await assert.rejects(remover(criarPlayer(), 0), erroMusica('A fila está vazia'));
  });

  test('uid de outra entrada (a fila mudou depois que a tela carregou): recusa', async () => {
    const player = await comFila();
    const uidDaA1 = player.queue.tracks[0].userData.uid;
    await assert.rejects(remover(player, 1, uidDaA1), erroMusica('A fila mudou'));
    assert.equal(player.queue.tracks.length, 3);
  });
});

describe('mover (sem fila justa)', () => {
  async function comFila() {
    const player = playerSemFilaJusta();
    await adicionarVarias(player, criarTracks(['A0', 'A1', 'A2', 'A3', 'A4']));
    return player; // fila: A1, A2, A3, A4
  }

  test('pra baixo e pra cima, como o arrayMove do painel', async () => {
    const player = await comFila();
    await mover(player, 0, 2);
    assert.deepEqual(titulos(player.queue.tracks), ['A2', 'A3', 'A1', 'A4']);
    await mover(player, 3, 0);
    assert.deepEqual(titulos(player.queue.tracks), ['A4', 'A2', 'A3', 'A1']);
  });

  test('devolve a música movida, sem ajuste', async () => {
    const player = await comFila();
    const movida = await mover(player, 0, 3);
    assert.equal(movida.titulo, 'A1');
    assert.equal(movida.ajustada, false);
  });

  test('posição inválida ou uid errado: recusa sem mexer', async () => {
    const player = await comFila();
    await assert.rejects(mover(player, 0, 9), erroMusica('Posição inválida'));
    await assert.rejects(mover(player, 0, 1, 'uid-errado'), erroMusica('A fila mudou'));
    assert.deepEqual(titulos(player.queue.tracks), ['A1', 'A2', 'A3', 'A4']);
  });
});

describe('pausar, continuar e posicionar', () => {
  async function tocando(track = criarTrack('A1')) {
    const player = criarPlayer();
    await adicionar(player, track);
    return player;
  }

  test('pausar duas vezes não dá erro (dois amigos clicando juntos)', async () => {
    const player = await tocando();
    await pausar(player);
    await pausar(player);
    assert.equal(player.paused, true);
  });

  test('pausar guarda a posição calculada (a barra do painel não "volta")', async () => {
    const player = await tocando();
    // como se o último aviso do Lavalink tivesse sido há 3 segundos, na posição 10s
    player.lastPosition = 10_000;
    player.lastPositionChange = Date.now() - 3000;
    await pausar(player);
    assert.ok(player.lastPosition >= 13_000 && player.lastPosition < 13_500, `ficou em ${player.lastPosition}`);
    assert.equal(listarFila(player).posicao, player.lastPosition);
  });

  test('continuar o que já está tocando não dá erro', async () => {
    const player = await tocando();
    await continuar(player);
    await pausar(player);
    await continuar(player);
    assert.equal(player.paused, false);
  });

  test('posicionar: dentro da música vai pro ponto; além do fim, para 1s antes', async () => {
    const player = await tocando();
    await posicionar(player, 60_000);
    await posicionar(player, 99_999_999);
    await posicionar(player, -50);
    assert.deepEqual(player.chamadas.seek, [60_000, 179_000, 0]);
  });

  test('posicionar numa live ou com posição que não é número: recusa', async () => {
    const live = await tocando(criarTrack('Live', ANA, { isStream: true }));
    await assert.rejects(posicionar(live, 1000), erroMusica('não dá pra adiantar'));
    const player = await tocando();
    await assert.rejects(posicionar(player, NaN), erroMusica('Posição inválida'));
  });

  test('sem nada tocando: os três recusam', async () => {
    const player = criarPlayer();
    for (const acao of [pausar, continuar, (p) => posicionar(p, 0)]) {
      await assert.rejects(acao(player), erroMusica('Não tem nada tocando'));
    }
  });
});

describe('embaralhar e repetir', () => {
  test('embaralhar precisa de pelo menos 2 músicas na fila', async () => {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A0', 'A1']));
    await assert.rejects(embaralhar(player), erroMusica('pelo menos 2 músicas'));
  });

  test('embaralhar mantém as mesmas músicas', async () => {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A0', 'A1', 'A2', 'A3', 'A4']));
    assert.equal(await embaralhar(player), 4);
    assert.deepEqual(titulos(player.queue.tracks).sort(), ['A1', 'A2', 'A3', 'A4']);
  });

  test('repetir aceita só os três modos', async () => {
    const player = criarPlayer();
    await repetir(player, 'queue');
    assert.equal(player.repeatMode, 'queue');
    await assert.rejects(repetir(player, 'sempre'), erroMusica('Modo de repetir inválido'));
  });
});

describe('listarFila e resumirMusica', () => {
  test('player parado: nada tocando, posição 0', () => {
    assert.deepEqual(listarFila(criarPlayer()), { atual: null, proximas: [], pausado: false, posicao: 0, repetir: 'off' });
  });

  test('o resumo tem o que o painel mostra, e de quem é a música', async () => {
    const player = criarPlayer();
    await adicionar(player, criarTrack('A1', BIA));
    const { atual } = listarFila(player);
    assert.equal(atual.titulo, 'A1');
    assert.equal(atual.pedidoPor, 'Bia');
    assert.equal(atual.pedidoPorId, BIA.id);
    assert.equal(atual.daRadio, false);
    assert.equal(typeof atual.uid, 'string');
  });

  test('música do modo rádio é marcada', () => {
    assert.equal(resumirMusica(criarTrack('R1', QUEM_RADIO)).daRadio, true);
  });
});

describe('mensagemDeErro', () => {
  test('ErroMusica mostra a própria mensagem; qualquer outro vira mensagem genérica', (t) => {
    const log = t.mock.method(console, 'error', () => {});
    assert.equal(mensagemDeErro(new ErroMusica('A fila está vazia')), 'A fila está vazia');
    assert.equal(mensagemDeErro(new TypeError('x is undefined')), 'Deu erro ao executar esse comando 😕');
    assert.equal(log.mock.callCount(), 1, 'o erro inesperado vai pro terminal');
  });
});

describe('fila justa no musica.js (o padrão)', () => {
  // Ana importou uma playlist e está tocando A0; depois chegam a Bia e o Caio
  async function festa() {
    const player = criarPlayer();
    await adicionarVarias(player, criarTracks(['A0', 'A1', 'A2', 'A3'], ANA));
    return player;
  }

  test('quem chega não espera a playlist inteira de quem chegou antes', async () => {
    const player = await festa();
    const daBia = await adicionar(player, criarTrack('B1', BIA));
    assert.equal(daBia.posicao, 1, 'a música da Bia é a próxima');
    const doCaio = await adicionar(player, criarTrack('C1', CAIO));
    assert.equal(doCaio.posicao, 2);
    assert.deepEqual(titulos(player.queue.tracks), ['B1', 'C1', 'A1', 'A2', 'A3']);
  });

  test('uma playlist que entra depois se reveza com o que já estava na fila', async () => {
    const player = await festa();
    await adicionarVarias(player, criarTracks(['B1', 'B2'], BIA));
    assert.deepEqual(titulos(player.queue.tracks), ['B1', 'A1', 'B2', 'A2', 'A3']);
  });

  test('arrastar muda a ordem das músicas de quem pediu, mas o revezamento fica', async () => {
    const player = await festa();
    await adicionarVarias(player, criarTracks(['B1', 'B2'], BIA)); // B1, A1, B2, A2, A3
    // arrasta a A3 (posição 4) pro topo
    const movida = await mover(player, 4, 0);
    // a A3 virou a primeira música DA ANA; a vez continua sendo da Bia
    assert.deepEqual(titulos(player.queue.tracks), ['B1', 'A3', 'B2', 'A1', 'A2']);
    assert.equal(movida.ajustada, true, 'ela não ficou onde foi solta: o painel avisa');
  });

  test('arrastar entre os lugares da mesma pessoa fica exatamente onde soltou', async () => {
    const player = await festa(); // só músicas da Ana: A1, A2, A3
    const movida = await mover(player, 2, 0);
    assert.deepEqual(titulos(player.queue.tracks), ['A3', 'A1', 'A2']);
    assert.equal(movida.ajustada, false);
  });

  test('embaralhar sorteia dentro de cada pessoa e mantém o revezamento', async () => {
    const player = await festa();
    await adicionarVarias(player, criarTracks(['B1', 'B2', 'B3'], BIA));
    await embaralhar(player);
    const donos = player.queue.tracks.map((t) => t.requester.username);
    assert.deepEqual(donos, ['Bia', 'Ana', 'Bia', 'Ana', 'Bia', 'Ana']);
  });

  test('fila cheia: quem tem menos músicas ganha a vaga de quem tem mais', async () => {
    const player = criarPlayer();
    player.queue.current = criarTrack('A0', ANA);
    await player.queue.add(criarTracks(Array.from({ length: MAX_FILA }, (_, i) => `A${i + 1}`), ANA));

    const daBia = await adicionar(player, criarTrack('B1', BIA));
    assert.equal(daBia.cedeu.titulo, `A${MAX_FILA}`, 'saiu a última música da Ana');
    assert.equal(daBia.posicao, 1);
    assert.equal(player.queue.tracks.length, MAX_FILA);
    // a Ana, que é quem mais tem, não ganha vaga de ninguém
    await assert.rejects(adicionar(player, criarTrack('A-extra', ANA)), erroMusica('A fila está cheia'));
  });

  test('desligando o modo, volta a ser ordem de chegada', async () => {
    const player = await festa();
    mudarModo(player.guildId, 'filaJusta', false);
    const daBia = await adicionar(player, criarTrack('B1', BIA));
    assert.equal(daBia.posicao, 4);
  });
});
