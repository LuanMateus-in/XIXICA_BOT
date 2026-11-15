// Os slash commands do bot: como cada um aparece no Discord (DEFINICOES) e o que cada um faz
// (criarComandos). Só recebem o comando e chamam a lógica (musica.js, votacao.js...).
// Não importa o index.js: o que é do Discord de verdade (entrar na call, quem está ouvindo)
// chega pelo "contexto" passado ao criarComandos. É isso que deixa testar os comandos com
// interações de mentira (testes/comandos.test.js).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { aplicarModo } from './eventos.js';
import { PERIODOS, resumirHistorico } from './historico.js';
import {
  ErroMusica, MAX_FILA, MAX_POR_PLAYLIST, QUEM_RADIO, adicionar, adicionarVarias, buscar, continuar,
  embaralhar, listarFila, mensagemDeErro, pausar, remover, repetir,
} from './musica.js';
import { MODOS, lerModos } from './preferencias.js';
import { pedirPulo } from './votacao.js';

// ---------- como os comandos aparecem no Discord ----------

const NOMES_DOS_PERIODOS = { call: 'Esta call', semana: 'Últimos 7 dias', tudo: 'Desde sempre' };

export const DEFINICOES = [
  new SlashCommandBuilder().setName('ping').setDescription('Responde com Pong!'),
  new SlashCommandBuilder()
    .setName('tocar')
    .setDescription('Toca uma música do YouTube')
    .addStringOption((opcao) =>
      opcao.setName('busca').setDescription('Nome da música ou link').setRequired(true),
    ),
  new SlashCommandBuilder().setName('pular').setDescription('Pula a música atual (com mais de 2 na call, vira votação)'),
  new SlashCommandBuilder().setName('fila').setDescription('Mostra a música atual e as próximas'),
  new SlashCommandBuilder()
    .setName('remover')
    .setDescription('Remove uma música da fila')
    .addIntegerOption((opcao) =>
      opcao.setName('posicao').setDescription('Número da música na /fila').setRequired(true).setMinValue(1),
    ),
  new SlashCommandBuilder().setName('pausar').setDescription('Pausa a música atual'),
  new SlashCommandBuilder().setName('continuar').setDescription('Continua a música pausada'),
  new SlashCommandBuilder().setName('embaralhar').setDescription('Embaralha as próximas músicas da fila'),
  new SlashCommandBuilder()
    .setName('repetir')
    .setDescription('Repete a fila ou a música atual')
    .addStringOption((opcao) =>
      opcao
        .setName('modo')
        .setDescription('O que repetir')
        .setRequired(true)
        // os valores são os modos do musica.js (MODOS_REPETIR)
        .addChoices(
          { name: 'A fila inteira', value: 'queue' },
          { name: 'Só a música atual', value: 'track' },
          { name: 'Nada (desligar)', value: 'off' },
        ),
    ),
  new SlashCommandBuilder()
    .setName('historico')
    .setDescription('A retrospectiva: o que tocou, as mais tocadas e quem mais pediu')
    .addStringOption((opcao) =>
      opcao
        .setName('periodo')
        .setDescription('De quando (padrão: esta call)')
        .addChoices(...PERIODOS.map((periodo) => ({ name: NOMES_DOS_PERIODOS[periodo], value: periodo }))),
    ),
  new SlashCommandBuilder()
    .setName('modo')
    .setDescription('Liga ou desliga a fila justa, a votação pra pular e o modo rádio (sem opções: mostra)')
    .addStringOption((opcao) =>
      opcao
        .setName('qual')
        .setDescription('Qual modo')
        .addChoices(...Object.entries(MODOS).map(([modo, { nome }]) => ({ name: nome, value: modo }))),
    )
    .addStringOption((opcao) =>
      opcao
        .setName('estado')
        .setDescription('Ligar ou desligar')
        .addChoices({ name: 'Ligar', value: 'ligar' }, { name: 'Desligar', value: 'desligar' }),
    ),
  new SlashCommandBuilder().setName('painel').setDescription('Manda o link do painel (só pra você)'),
  new SlashCommandBuilder().setName('sair').setDescription('Sai do canal de voz'),
];

// ---------- comandos em dia no Discord ----------
// O Discord só fica sabendo de um comando novo quando a lista é enviada pra ele. Pra ninguém
// precisar lembrar do "npm run deploy" a cada atualização, o bot confere ao ligar se a lista
// mudou desde a última vez que foi enviada (por uma "impressão digital" dela, guardada em
// dados/comandos.json) e só reenvia se mudou.

// ARQUIVO_COMANDOS: só pros testes usarem outro arquivo
const ARQUIVO_COMANDOS =
  process.env.ARQUIVO_COMANDOS ?? fileURLToPath(new URL('../dados/comandos.json', import.meta.url));

const impressaoDigital = () =>
  createHash('sha256').update(JSON.stringify(DEFINICOES.map((comando) => comando.toJSON()))).digest('hex');

function lerRegistro() {
  try {
    return existsSync(ARQUIVO_COMANDOS) ? JSON.parse(readFileSync(ARQUIVO_COMANDOS, 'utf8')) : {};
  } catch {
    return {}; // arquivo estragado: trata como "nunca enviei"
  }
}

// onde os comandos valem: num servidor só (GUILD_ID) ou em todos ("global")
const chaveDoRegistro = (clientId, guildId) => `${clientId}:${guildId || 'global'}`;

// a lista atual é diferente da última enviada pra este bot, neste modo (servidor ou global)?
export function comandosMudaram(clientId, guildId) {
  return lerRegistro()[chaveDoRegistro(clientId, guildId)] !== impressaoDigital();
}

// Anota que a lista atual foi enviada (ou, com apagados = true, que os comandos foram
// apagados: o próximo ligar envia de novo).
export function anotarComandos(clientId, guildId, apagados = false) {
  const registro = lerRegistro();
  if (apagados) delete registro[chaveDoRegistro(clientId, guildId)];
  else registro[chaveDoRegistro(clientId, guildId)] = impressaoDigital();
  try {
    mkdirSync(dirname(ARQUIVO_COMANDOS), { recursive: true });
    writeFileSync(ARQUIVO_COMANDOS, JSON.stringify(registro, null, 2));
  } catch (erro) {
    console.error('Não consegui anotar os comandos enviados:', erro.message);
  }
}

// ---------- textos ----------

// 3723000 -> "62:03" (mm:ss)
function formatarDuracao(ms) {
  const totalSegundos = Math.floor(ms / 1000);
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
}

// duração de uma música do musica.js: numa live a duração não faz sentido
function exibirDuracao(musica) {
  return musica.aoVivo ? 'AO VIVO' : formatarDuracao(musica.duracao);
}

// 5400000 -> "1h30"; 480000 -> "8 min" (pra somas de tempo, onde os segundos não importam)
function formatarTempo(ms) {
  const minutos = Math.round(ms / 60000);
  return minutos < 60 ? `${minutos} min` : `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`;
}

// corta textos longos: encurtar('Uma música com nome enorme', 10) -> 'Uma músic…'
function encurtar(texto, max) {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

// o que o /repetir responde (e o /fila mostra) pra cada modo
const FRASES_REPETIR = {
  off: '➡️ Sem repetir',
  queue: '🔁 Repetindo a fila',
  track: '🔂 Repetindo a música atual',
};

// o que cada modo da call faz, em uma linha (o /modo mostra)
const EXPLICACAO_DOS_MODOS = {
  filaJusta: 'as músicas se revezam entre quem pediu, em vez de tocar na ordem de chegada',
  votacao: 'com mais de 2 pessoas na call, pular precisa da maioria (quem pediu a música pula direto)',
  radio: 'quando a fila acaba, eu continuo com músicas parecidas em vez de ficar em silêncio',
};

const ID_DO_BOTAO_DE_VOTAR = 'votar-pular';

const textoDaVotacao = ({ musica, votos, necessarios }) =>
  `🗳️ Votação pra pular **${encurtar(musica.titulo, 80)}**: ${votos} de ${necessarios} votos`;

// o botão "Votar pra pular" guarda o uid da música: um botão velho não vota na música nova
const botaoDeVotar = (uid) =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ID_DO_BOTAO_DE_VOTAR}:${uid}`)
      .setLabel('Votar pra pular')
      .setEmoji('⏭️')
      .setStyle(ButtonStyle.Secondary),
  );

// Quem pediu, no formato que o musica.js usa pro "pedida por".
// displayName: o apelido no servidor (ou o nome global), o mesmo que aparece no Discord.
// O mesmo formato vale pro /tocar e pra sessão do painel, então os dois mostram o mesmo nome.
function quemPediu(interaction) {
  return { id: interaction.user.id, username: interaction.member?.displayName ?? interaction.user.username };
}

// ---------- o que cada comando faz ----------

// contexto: o que vem do index.js (a parte que depende do Discord e do processo)
//   lavalink                    -> o LavalinkManager
//   ping()                      -> a latência do bot, em ms
//   painelUrl                   -> o endereço do painel
//   notificar(guildId)          -> manda o estado novo pro painel
//   avisar(guildId, texto)      -> manda um aviso pro painel
//   ouvintes(guildId)           -> ids de quem está na call do bot (sem bots)
//   garantirPlayer(interaction) -> { player, criadoAgora }: põe o bot na call de quem chamou
//   sairDaCall(player, motivo)  -> tira o bot da call ('comando' ou 'busca')
export function criarComandos({ lavalink, ping, painelUrl, notificar, avisar, ouvintes, garantirPlayer, sairDaCall }) {
  // pega o player do servidor ou lança um erro com mensagem pro usuário
  function pegarPlayer(guildId) {
    const player = lavalink.getPlayer(guildId);
    if (!player) throw new ErroMusica('Não estou tocando nada');
    return player;
  }

  const comandos = {
    async ping(interaction) {
      await interaction.reply(`Pong! Latência: ${ping()}ms`);
    },

    async tocar(interaction) {
      // Antes do deferReply: se a pessoa não estiver em call ou o bot estiver em outra,
      // o erro sai como resposta ephemeral (pelo catch do tratar), visível só pra ela
      const { player, criadoAgora } = await garantirPlayer(interaction);
      const busca = interaction.options.getString('busca');

      // a busca pode passar dos 3 segundos, então avisa o Discord que a resposta vem depois
      await interaction.deferReply();

      // Se o player acabou de ser criado e nada chegou a tocar, o queueEnd nunca dispara
      // e o bot ficaria na call pra sempre. Nesses casos quem tira o bot da call é o próprio /tocar.
      // No Discord não tem tela pra escolher, então o /tocar decide sozinho:
      // - texto ou link de vídeo: o 1º resultado;
      // - link de vídeo DENTRO de playlist (watch?v=X&list=Y, ex.: um "Mix"): só aquele vídeo.
      //   Quem cola um link assim quase sempre queria a música, não as 25+ do mix;
      // - link de playlist pura (playlist?list=Y): a playlist inteira, até MAX_POR_PLAYLIST.
      // (No painel, a pessoa escolhe entre "só esta música" e "playlist inteira".)
      let resposta;
      try {
        // buscar lança ErroMusica se não achar nada
        const resultado = await buscar(player, busca, quemPediu(interaction));
        if (resultado.tipo === 'playlist' && !resultado.selecionada) {
          const { adicionadas, total } = await adicionarVarias(player, resultado.tracks);
          resposta = `🍯 Adicionadas ${adicionadas} músicas de **${resultado.nome}**` +
            (adicionadas < total ? ` (de ${total}: o limite é ${MAX_POR_PLAYLIST} por vez e ${MAX_FILA} na fila)` : '');
        } else {
          const escolhida = resultado.tipo === 'playlist' ? resultado.selecionada : resultado.tracks[0];
          const musica = await adicionar(player, escolhida);
          resposta = `🍯 Adicionada: **${musica.titulo}** - ${musica.autor}`;
          // com a fila justa, a música não vai pro fim: diz onde ela ficou
          if (musica.posicao > 0) resposta += ` · ${musica.posicao}ª da fila`;
          if (musica.cedeu) {
            const aviso = `A fila estava cheia: "${musica.cedeu.titulo}" (de ${musica.cedeu.pedidoPor}) saiu pra dar a vez`;
            resposta += `\n⚖️ ${aviso}`;
            avisar(interaction.guildId, aviso);
          }
        }
      } catch (erro) {
        // o "Cheguei" já foi dito, então a saída é anunciada no chat (ver o index.js)
        if (criadoAgora) await sairDaCall(player, 'busca').catch(console.error);
        throw erro; // o catch do tratar avisa o usuário
      }

      // fora do try: se a resposta falhar, a música já está tocando e o bot não deve sair da call
      // a lib não emite evento quando algo entra na fila: avisa o painel na mão
      // (se nada estava tocando, o trackStart logo em seguida avisa de novo, sem problema)
      notificar(interaction.guildId);
      await interaction.editReply(resposta);
    },

    async pular(interaction) {
      const player = pegarPlayer(interaction.guildId);
      const resultado = await pedirPulo(player, interaction.user.id, ouvintes(interaction.guildId));
      if (resultado.pulou) {
        // sem notificar aqui: logo depois do pulo a queue.current ainda é a música antiga.
        // Quem avisa o painel é o trackStart (próxima música) ou o queueEnd (era a última).
        await interaction.reply(`⏭️ Pulei: **${resultado.musica.titulo}**`);
        return;
      }
      // virou voto: o painel mostra a contagem, e o chat ganha o botão pros outros votarem
      notificar(interaction.guildId);
      await interaction.reply({ content: textoDaVotacao(resultado), components: [botaoDeVotar(resultado.musica.uid)] });
    },

    async pausar(interaction) {
      const musica = await pausar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`⏸️ Pausei: **${musica.titulo}**`);
    },

    async continuar(interaction) {
      const musica = await continuar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`▶️ Continuando: **${musica.titulo}**`);
    },

    async embaralhar(interaction) {
      const quantas = await embaralhar(pegarPlayer(interaction.guildId));
      notificar(interaction.guildId);
      await interaction.reply(`🔀 Embaralhei as ${quantas} músicas da fila`);
    },

    async repetir(interaction) {
      const modo = interaction.options.getString('modo');
      await repetir(pegarPlayer(interaction.guildId), modo);
      notificar(interaction.guildId);
      await interaction.reply(FRASES_REPETIR[modo]);
    },

    async fila(interaction) {
      const { atual, proximas, pausado, repetir: modoRepetir } = listarFila(pegarPlayer(interaction.guildId));
      if (!atual && proximas.length === 0) {
        await interaction.reply('A fila está vazia');
        return;
      }

      const linhas = [];
      if (atual) {
        linhas.push(`${pausado ? '⏸️ **Pausada:**' : '🎵 **Tocando agora:**'} ${encurtar(atual.titulo, 80)} - ${encurtar(atual.autor, 30)} \`${exibirDuracao(atual)}\``);
      }
      if (modoRepetir !== 'off') linhas.push(FRASES_REPETIR[modoRepetir]);
      if (proximas.length > 0) {
        linhas.push('', '**Próximas:**');
        // Limite de 2000 caracteres do Discord: no máximo 10 linhas, e cada parte da linha
        // tem tamanho máximo (~150 caracteres por linha no pior caso, ~1700 no total)
        proximas.slice(0, 10).forEach((musica, i) => {
          linhas.push(`${i + 1}. ${encurtar(musica.titulo, 60)} - ${encurtar(musica.autor, 30)} \`${exibirDuracao(musica)}\` (pedida por ${encurtar(musica.pedidoPor, 32)})`);
        });
        if (proximas.length > 10) {
          linhas.push(`... e mais ${proximas.length - 10}`);
        }
      }

      await interaction.reply(linhas.join('\n'));
    },

    async remover(interaction) {
      // pro usuário a fila começa em 1, no array começa em 0
      const posicao = interaction.options.getInteger('posicao') - 1;
      const removida = await remover(pegarPlayer(interaction.guildId), posicao);
      // remover da fila não gera evento na lib: avisa o painel na mão
      notificar(interaction.guildId);
      await interaction.reply(`🗑️ Removi: **${removida.titulo}**`);
    },

    async historico(interaction) {
      const periodo = interaction.options.getString('periodo') ?? 'call';
      const sessao = lavalink.getPlayer(interaction.guildId)?.getData('sessao');
      const resumo = resumirHistorico(interaction.guildId, { periodo, sessao, idRadio: QUEM_RADIO.id });
      if (resumo.recentes.length === 0) {
        await interaction.reply(periodo === 'tudo' ? 'Ainda não toquei nada por aqui' : 'Não toquei nada nesse período');
        return;
      }

      // (mesmo cuidado do /fila com os 2000 caracteres: poucas linhas, cada uma com tamanho máximo)
      const linhas = [`📜 **Retrospectiva · ${NOMES_DOS_PERIODOS[periodo]}** · ${resumo.musicas} ${resumo.musicas === 1 ? 'música' : 'músicas'} · ${formatarTempo(resumo.tempo)}`];
      if (resumo.maisTocadas.length > 0) {
        linhas.push('', '**Mais tocadas:**');
        resumo.maisTocadas.forEach(({ musica, vezes }, i) => {
          linhas.push(`${i + 1}. ${encurtar(musica.titulo, 70)} - ${encurtar(musica.autor, 30)} (${vezes}×)`);
        });
      }
      if (resumo.quemMaisPediu.length > 0) {
        linhas.push('', `**Quem mais pediu:** ${resumo.quemMaisPediu.map(({ nome, musicas }) => `${encurtar(nome, 32)} (${musicas})`).join(' · ')}`);
      }
      linhas.push('', '**Últimas:**');
      resumo.recentes.slice(0, 8).forEach(({ musica, pedidoPor, daRadio, contou }) => {
        linhas.push(`• ${encurtar(musica.titulo, 70)} (${daRadio ? 'da rádio' : `pedida por ${encurtar(pedidoPor, 32)}`}${contou ? '' : ', pulada'})`);
      });
      linhas.push('', `O painel tem a retrospectiva completa e o "tocar de novo": <${painelUrl}>`);

      await interaction.reply(linhas.join('\n'));
    },

    async modo(interaction) {
      const qual = interaction.options.getString('qual');
      const estado = interaction.options.getString('estado');
      const guildId = interaction.guildId;

      // sem dizer qual modo e pra qual estado: só mostra como está
      if (!qual || !estado) {
        const modos = lerModos(guildId);
        const linhas = Object.entries(MODOS).map(
          ([modo, { nome }]) => `${modos[modo] ? '🟢' : '⚪'} **${nome}** (${modos[modo] ? 'ligado' : 'desligado'}): ${EXPLICACAO_DOS_MODOS[modo]}`,
        );
        await interaction.reply(`${linhas.join('\n')}\n\nPra mudar: \`/modo qual: estado:\``);
        return;
      }

      // com o bot tocando, só quem está ouvindo muda as regras da call
      if (lavalink.getPlayer(guildId) && !ouvintes(guildId).includes(interaction.user.id)) {
        throw new ErroMusica('Entre na call pra mudar os modos');
      }

      const ligado = estado === 'ligar';
      await aplicarModo(lavalink, guildId, qual, ligado, ouvintes(guildId));
      const frase = `${MODOS[qual].nome}: ${ligado ? 'ligado' : 'desligado'}`;
      // quem está no painel fica sabendo quem mudou e vê os botões dos modos atualizados
      avisar(guildId, `${quemPediu(interaction).username} mudou · ${frase}`);
      notificar(guildId);
      await interaction.reply(`${ligado ? '🟢' : '⚪'} **${frase}**. ${ligado ? `Agora ${EXPLICACAO_DOS_MODOS[qual]}.` : ''}`.trim());
    },

    async painel(interaction) {
      // só pra quem pediu, e com um botão de link (o chat não fica cheio de links repetidos)
      const linha = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Abrir o painel').setStyle(ButtonStyle.Link).setURL(painelUrl),
      );
      await interaction.reply({
        content: '🐝 O painel da XIXICA: entre com o Discord e fique na call em que eu estiver tocando.',
        components: [linha],
        flags: MessageFlags.Ephemeral,
      });
    },

    async sair(interaction) {
      const player = lavalink.getPlayer(interaction.guildId);
      if (!player) throw new ErroMusica('Não estou em nenhuma call');
      // o "Saí da call" pro servidor inteiro sai do playerDestroy (ver o index.js);
      // a resposta ao comando fica só pra quem pediu, senão o chat teria a frase duas vezes
      await sairDaCall(player, 'comando');
      await interaction.reply({ content: 'Ok 🐝', flags: MessageFlags.Ephemeral });
    },
  };

  // Alguém apertou o botão "Votar pra pular" de uma mensagem de votação.
  async function votarPeloBotao(interaction) {
    const uid = interaction.customId.slice(ID_DO_BOTAO_DE_VOTAR.length + 1);
    const player = lavalink.getPlayer(interaction.guildId);
    // a música daquela votação já passou (pulada, acabou, o bot saiu): tira o botão da mensagem
    if (player?.queue.current?.userData?.uid !== uid) {
      await interaction.update({ content: '🗳️ Essa votação já acabou.', components: [] });
      return;
    }

    const resultado = await pedirPulo(player, interaction.user.id, ouvintes(interaction.guildId), uid);
    if (resultado.pulou) {
      await interaction.update({ content: `⏭️ Pulei por votação: **${resultado.musica.titulo}**`, components: [] });
      return;
    }
    if (resultado.jaTinhaVotado) {
      await interaction.reply({
        content: `Seu voto já está contado (${resultado.votos} de ${resultado.necessarios})`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    notificar(interaction.guildId);
    await interaction.update({ content: textoDaVotacao(resultado), components: [botaoDeVotar(uid)] });
  }

  // A porta de entrada: toda interação do Discord passa por aqui (o index.js só repassa).
  async function tratar(interaction) {
    try {
      if (interaction.isChatInputCommand()) {
        await comandos[interaction.commandName]?.(interaction);
      } else if (interaction.isButton() && interaction.customId.startsWith(`${ID_DO_BOTAO_DE_VOTAR}:`)) {
        await votarPeloBotao(interaction);
      }
    } catch (erro) {
      // mesma regra do painel: ErroMusica mostra a mensagem dele, o resto vira mensagem genérica
      const mensagem = mensagemDeErro(erro);

      // avisa o usuário, mas só se ainda não respondemos (responder duas vezes gera outro erro)
      // o próprio aviso também pode falhar (ex.: interação expirou), então não deixa derrubar o bot
      if (interaction.isRepliable() && !interaction.replied) {
        if (interaction.deferred) {
          // depois do deferReply só dá pra usar editReply (senão fica "pensando..." para sempre)
          await interaction.editReply(mensagem).catch(console.error);
        } else {
          await interaction.reply({ content: mensagem, flags: MessageFlags.Ephemeral }).catch(console.error);
        }
      }
    }
  }

  return { tratar };
}
