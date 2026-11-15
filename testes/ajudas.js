// Peças de mentira pros testes: músicas, um player e interações do Discord.
// O player imita o Player da lavalink-client só no que o bot usa, mas a FILA é a de verdade
// (a classe Queue da lib): add, splice, remove e shuffle se comportam como no bot rodando.
import { Queue, QueueSaver } from 'lavalink-client';

export const ANA = { id: 'u-ana', username: 'Ana' };
export const BIA = { id: 'u-bia', username: 'Bia' };
export const CAIO = { id: 'u-caio', username: 'Caio' };
export const DUDA = { id: 'u-duda', username: 'Duda' };

// Uma música como a lib entrega. nome vira título e id ("A1" -> id "id-A1").
export function criarTrack(nome, quem = ANA, extras = {}) {
  return {
    encoded: `enc-${nome}`,
    info: {
      identifier: `id-${nome}`,
      title: nome,
      author: `Autor de ${nome}`,
      duration: 180_000,
      isStream: false,
      isSeekable: true,
      sourceName: 'youtube',
      uri: `https://www.youtube.com/watch?v=id-${nome}`,
      artworkUrl: null,
      ...extras,
    },
    requester: quem,
  };
}

// várias de uma vez: criarTracks(['A1', 'A2'], ANA)
export const criarTracks = (nomes, quem) => nomes.map((nome) => criarTrack(nome, quem));

let proximoServidor = 1;

// Um player de mentira. Cada um ganha um servidor (guildId) novo, pra os modos e o histórico
// de um teste não vazarem pro outro.
//   buscas: as respostas que o player.search vai devolver, em ordem (ou uma função)
export function criarPlayer({ guildId = `servidor-${proximoServidor++}`, fontes = ['youtube'], buscas = [] } = {}) {
  const dados = new Map();
  const player = {
    guildId,
    voiceChannelId: 'canal-de-voz',
    queue: new Queue(guildId, {}, new QueueSaver()),
    node: { info: { sourceManagers: fontes } },
    playing: false,
    paused: false,
    repeatMode: 'off',
    lastPosition: 0,
    lastPositionChange: null,
    // o que foi chamado, pros testes conferirem ("tocou?", "pulou quantas vezes?")
    chamadas: { play: 0, skip: 0, stopPlaying: 0, search: [], seek: [] },

    get position() {
      return this.lastPosition + (this.lastPositionChange ? Date.now() - this.lastPositionChange : 0);
    },
    setData(chave, valor) {
      dados.set(chave, valor);
      return this;
    },
    getData(chave) {
      return dados.get(chave);
    },

    // como na lib: sem música atual, puxa a primeira da fila
    async play() {
      this.chamadas.play++;
      if (!this.queue.current) this.queue.current = this.queue.tracks.shift() ?? null;
      this.playing = Boolean(this.queue.current);
      this.lastPosition = 0;
      this.lastPositionChange = Date.now();
      return this;
    },
    // como na lib: com a fila vazia, lança erro; senão a próxima vira a atual
    // (no bot isso acontece um instante depois, quando o Lavalink confirma; aqui é na hora)
    async skip() {
      if (!this.queue.tracks.length) throw new RangeError("Can't skip more than the queue size");
      this.chamadas.skip++;
      if (this.repeatMode === 'queue' && this.queue.current) this.queue.tracks.push(this.queue.current);
      this.queue.current = this.queue.tracks.shift();
      return this;
    },
    async stopPlaying() {
      this.chamadas.stopPlaying++;
      this.queue.tracks.splice(0);
      this.queue.current = null;
      this.playing = false;
      this.paused = false;
      return this;
    },
    async pause() {
      if (this.paused) throw new Error('Player is already paused - not able to pause.');
      this.paused = true;
      this.lastPositionChange = null;
      return this;
    },
    async resume() {
      if (!this.paused) throw new Error("Player isn't paused - not able to resume.");
      this.paused = false;
      this.lastPositionChange = Date.now();
      return this;
    },
    async seek(posicao) {
      this.chamadas.seek.push(posicao);
      this.lastPosition = posicao;
      return this;
    },
    async setRepeatMode(modo) {
      this.repeatMode = modo;
      return this;
    },
    async search(pedido, requester) {
      this.chamadas.search.push(pedido);
      const resposta = typeof buscas === 'function' ? buscas(pedido, requester) : buscas.shift();
      if (!resposta) throw new Error(`O teste não previu esta busca: ${JSON.stringify(pedido)}`);
      return resposta;
    },
  };
  return player;
}

// respostas do player.search, no formato da lib
export const achou = (tracks) => ({ loadType: 'search', tracks });
export const achouPlaylist = (tracks, nome = 'Playlist', selecionada = null) => ({
  loadType: 'playlist',
  tracks,
  playlist: { name: nome, selectedTrack: selecionada },
});
export const naoAchou = () => ({ loadType: 'empty', tracks: [] });
export const deuErro = (linhas = 'Caused by: algo deu errado') => ({
  loadType: 'error',
  tracks: [],
  exception: { message: 'Something went wrong', causeStackTrace: linhas },
});

// os títulos de uma lista de tracks ou de resumos, pra comparar ordem com uma linha só
export const titulos = (lista) => lista.map((item) => item.info?.title ?? item.titulo);

// Uma interação de slash command de mentira. Guarda o que o bot respondeu em .respostas:
//   [{ tipo: 'reply' | 'editReply' | 'deferReply' | 'update', conteudo, efemera, botoes }]
export function criarInteracao({ comando, opcoes = {}, quem = ANA, guildId, botao } = {}) {
  const interacao = {
    commandName: comando,
    customId: botao,
    guildId,
    user: { id: quem.id, username: quem.username },
    member: { displayName: quem.username },
    replied: false,
    deferred: false,
    respostas: [],
    options: {
      getString: (nome) => opcoes[nome] ?? null,
      getInteger: (nome) => opcoes[nome] ?? null,
    },
    isChatInputCommand: () => Boolean(comando),
    isButton: () => Boolean(botao),
    isRepliable: () => true,
    async deferReply() {
      this.deferred = true;
      this.respostas.push({ tipo: 'deferReply' });
    },
    async reply(resposta) {
      this.replied = true;
      this.respostas.push(anotar('reply', resposta));
    },
    async editReply(resposta) {
      this.replied = true;
      this.respostas.push(anotar('editReply', resposta));
    },
    async update(resposta) {
      this.replied = true;
      this.respostas.push(anotar('update', resposta));
    },
    // a última resposta com texto (o que o usuário vê no fim)
    get resposta() {
      return this.respostas.findLast((r) => r.conteudo !== undefined);
    },
  };
  return interacao;
}

function anotar(tipo, resposta) {
  const objeto = typeof resposta === 'string' ? { content: resposta } : resposta;
  return {
    tipo,
    conteudo: objeto.content,
    efemera: Boolean(objeto.flags),
    // os customId (ou links) dos botões da resposta
    botoes: (objeto.components ?? []).flatMap((linha) =>
      linha.components.map((b) => b.data.custom_id ?? b.data.url),
    ),
  };
}
