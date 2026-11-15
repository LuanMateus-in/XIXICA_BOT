import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DEFINICOES, anotarComandos, comandosMudaram, criarComandos } from '../src/comandos.js';
import { ErroMusica, adicionar } from '../src/musica.js';
import { lerModos } from '../src/preferencias.js';
import { ANA, BIA, CAIO, DUDA, achou, criarInteracao, criarPlayer, criarTrack, naoAchou } from './ajudas.js';

// Os comandos com um "index.js" de mentira em volta. Guarda o que eles pediram de volta.
//   player: o player do servidor (ou null, bot fora da call) · ouvintes: quem está na call
function montar({ player = criarPlayer(), ouvintes = [ANA.id], criadoAgora = false } = {}) {
  const chamadas = { notificar: 0, avisos: [], saidas: [] };
  const comandos = criarComandos({
    lavalink: { getPlayer: (guildId) => (player && guildId === player.guildId ? player : undefined) },
    ping: () => 42,
    painelUrl: 'https://painel.exemplo',
    notificar: () => chamadas.notificar++,
    avisar: (_guildId, texto) => chamadas.avisos.push(texto),
    ouvintes: () => ouvintes,
    garantirPlayer: async () => {
      if (!player) throw new ErroMusica('Entre em um canal de voz primeiro');
      return { player, criadoAgora };
    },
    sairDaCall: async (_player, motivo) => chamadas.saidas.push(motivo),
  });
  // roda um comando como se alguém tivesse digitado no Discord
  async function rodar(opcoes) {
    const interacao = criarInteracao({ guildId: player?.guildId ?? 'sem-bot', ...opcoes });
    await comandos.tratar(interacao);
    return interacao;
  }
  return { player, chamadas, rodar };
}

describe('/tocar', () => {
  test('busca, põe na fila e responde', async () => {
    const { player, chamadas, rodar } = montar({ player: criarPlayer({ buscas: [achou([criarTrack('Hit')])] }) });
    const interacao = await rodar({ comando: 'tocar', opcoes: { busca: 'hit' } });
    assert.match(interacao.resposta.conteudo, /Adicionada: \*\*Hit\*\*/);
    assert.equal(player.queue.current.info.title, 'Hit');
    assert.equal(chamadas.notificar, 1);
  });

  test('a busca falhou logo depois de entrar na call: sai e avisa só quem pediu', async () => {
    const { chamadas, rodar } = montar({ player: criarPlayer({ buscas: [naoAchou()] }), criadoAgora: true });
    const interacao = await rodar({ comando: 'tocar', opcoes: { busca: 'xyzzy' } });
    assert.deepEqual(chamadas.saidas, ['busca']);
    assert.equal(interacao.resposta.tipo, 'editReply'); // depois do deferReply
    assert.match(interacao.resposta.conteudo, /Não encontrei nada/);
  });

  test('fora de um canal de voz: erro só pra quem pediu', async () => {
    const { rodar } = montar({ player: null });
    const interacao = await rodar({ comando: 'tocar', opcoes: { busca: 'x' } });
    assert.equal(interacao.resposta.efemera, true);
    assert.match(interacao.resposta.conteudo, /Entre em um canal de voz/);
  });
});

describe('/pular e o botão de votar', () => {
  async function callCheia() {
    const montado = montar({ ouvintes: [ANA.id, BIA.id, CAIO.id, DUDA.id] });
    await adicionar(montado.player, criarTrack('DaAna', ANA));
    await adicionar(montado.player, criarTrack('Depois', BIA));
    return montado;
  }

  test('com a call cheia, vira votação com botão; a maioria pula', async () => {
    const { player, rodar } = await callCheia();
    const pedido = await rodar({ comando: 'pular', quem: BIA });
    assert.match(pedido.resposta.conteudo, /1 de 3 votos/);
    const [botao] = pedido.resposta.botoes;
    assert.equal(botao, `votar-pular:${player.queue.current.userData.uid}`);

    const segundo = await rodar({ botao, quem: CAIO });
    assert.equal(segundo.resposta.tipo, 'update');
    assert.match(segundo.resposta.conteudo, /2 de 3 votos/);

    const terceiro = await rodar({ botao, quem: DUDA });
    assert.match(terceiro.resposta.conteudo, /Pulei por votação: \*\*DaAna\*\*/);
    assert.deepEqual(terceiro.resposta.botoes, []);
  });

  test('votar duas vezes: só quem votou fica sabendo', async () => {
    const { rodar } = await callCheia();
    const { resposta } = await rodar({ comando: 'pular', quem: BIA });
    const denovo = await rodar({ botao: resposta.botoes[0], quem: BIA });
    assert.equal(denovo.resposta.efemera, true);
    assert.match(denovo.resposta.conteudo, /já está contado/);
  });

  test('botão de uma música que já passou: a votação acabou', async () => {
    const { rodar } = await callCheia();
    const velho = await rodar({ botao: 'votar-pular:uid-antigo', quem: CAIO });
    assert.match(velho.resposta.conteudo, /Essa votação já acabou/);
  });

  test('quem pediu a música pula direto', async () => {
    const { rodar } = await callCheia();
    const pedido = await rodar({ comando: 'pular', quem: ANA });
    assert.match(pedido.resposta.conteudo, /Pulei: \*\*DaAna\*\*/);
  });
});

describe('/modo', () => {
  test('sem opções, mostra como cada modo está', async () => {
    const { rodar } = montar();
    const { resposta } = await rodar({ comando: 'modo' });
    assert.match(resposta.conteudo, /Fila justa\*\* \(ligado\)/);
    assert.match(resposta.conteudo, /Modo rádio\*\* \(desligado\)/);
  });

  test('quem está na call liga um modo e o painel fica sabendo', async () => {
    const { player, chamadas, rodar } = montar();
    await rodar({ comando: 'modo', opcoes: { qual: 'radio', estado: 'ligar' } });
    assert.equal(lerModos(player.guildId).radio, true);
    assert.deepEqual(chamadas.avisos, ['Ana mudou · Modo rádio: ligado']);
  });

  test('com o bot tocando, quem está fora da call não muda nada', async () => {
    const { player, rodar } = montar({ ouvintes: [BIA.id] });
    const { resposta } = await rodar({ comando: 'modo', opcoes: { qual: 'votacao', estado: 'desligar' } });
    assert.match(resposta.conteudo, /Entre na call/);
    assert.equal(lerModos(player.guildId).votacao, true);
  });
});

describe('outros comandos', () => {
  test('/painel: um botão com o link, só pra quem pediu', async () => {
    const { rodar } = montar();
    const { resposta } = await rodar({ comando: 'painel' });
    assert.equal(resposta.efemera, true);
    assert.deepEqual(resposta.botoes, ['https://painel.exemplo']);
  });

  test('/historico sem nada tocado', async () => {
    const { rodar } = montar();
    const { resposta } = await rodar({ comando: 'historico', opcoes: { periodo: 'tudo' } });
    assert.equal(resposta.conteudo, 'Ainda não toquei nada por aqui');
  });

  test('/fila lista a atual e as próximas, com quem pediu', async () => {
    const { player, rodar } = montar();
    await adicionar(player, criarTrack('Agora'));
    await adicionar(player, criarTrack('Depois', BIA));
    const { resposta } = await rodar({ comando: 'fila' });
    assert.match(resposta.conteudo, /Tocando agora:\*\* Agora/);
    assert.match(resposta.conteudo, /1\. Depois .* \(pedida por Bia\)/);
  });

  test('erro inesperado: mensagem genérica, sem derrubar o bot', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { player, rodar } = montar();
    await adicionar(player, criarTrack('Agora'));
    player.pause = async () => {
      throw new Error('Lavalink caiu');
    };
    const { resposta } = await rodar({ comando: 'pausar' });
    assert.equal(resposta.efemera, true);
    assert.doesNotMatch(resposta.conteudo, /Lavalink caiu/);
  });
});

describe('comandos em dia no Discord', () => {
  test('só precisa reenviar quando a lista muda (ou depois de apagar)', () => {
    assert.equal(comandosMudaram('bot-1', 'servidor-x'), true);
    anotarComandos('bot-1', 'servidor-x');
    assert.equal(comandosMudaram('bot-1', 'servidor-x'), false);
    // global é outro registro
    assert.equal(comandosMudaram('bot-1', undefined), true);
    anotarComandos('bot-1', 'servidor-x', true);
    assert.equal(comandosMudaram('bot-1', 'servidor-x'), true);
  });

  test('os comandos cabem nas regras do Discord (nome e descrição)', () => {
    for (const definicao of DEFINICOES) {
      const json = definicao.toJSON();
      assert.match(json.name, /^[a-z]{1,32}$/);
      assert.ok(json.description.length <= 100, `descrição longa: /${json.name}`);
    }
  });
});
