import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useState } from 'react';
import { exibirDuracao, formatarDuracao } from './formatar.js';
import {
  Favo, IconeAbelha, IconeArrastar, IconeEmbaralhar, IconePausar, IconePular, IconeRadio, IconeRemover,
  IconeRepetir, IconeTocar,
} from './Icones.jsx';

// O botão de repetir passa pelos modos nesta ordem: desligado -> fila -> música -> desligado.
// (os nomes dos modos são os do bot: 'off', 'queue', 'track')
const REPETIR = {
  off: { proximo: 'queue', texto: 'Repetir: desligado' },
  queue: { proximo: 'track', texto: 'Repetir: a fila inteira' },
  track: { proximo: 'off', texto: 'Repetir: só esta música' },
};

// a lista é vertical: o item arrastado só anda pra cima e pra baixo
// (um "modifier" do dnd-kit recebe o deslocamento e devolve o deslocamento ajustado)
const soVertical = ({ transform }) => ({ ...transform, x: 0 });

// Mostra a música atual (com a barra de progresso e os controles) e a lista das próximas
// (que dá pra reordenar arrastando).
// Recebe os dados prontos por props: quem fala com o socket é o App.
//   estado:  o que o bot mandou (atual, proximas, pausado, posicao, repetir, modos, ouvintes,
//            votacao) + recebidoEm
//   acoes:   aoRemover(posicao, uid), aoPular(uid), aoMover(de, para, uid), aoPausar(uid),
//            aoContinuar(uid), aoPosicionar(uid, ms), aoEmbaralhar(), aoRepetir(modo).
//            Vêm do App, que trata a resposta e os erros.
//   tema:    o tema especial da música atual, ou null (ver temas.js): troca o "Tocando agora"
//   eu:      o id de quem está olhando (marca as músicas e o voto dela)
//   lateral: o que vai embaixo dos controles, na coluna do disco (os modos da call)
//   encerrando: a fila acabou e esta é a "cena de fim" (ver o App): o rótulo vira "Fim" e
//            tudo some aos poucos, sem dar pra clicar em nada
export default function Fila({ estado, acoes, tema, eu, lateral, encerrando = false }) {
  const { atual, proximas, pausado, repetir, modos, ouvintes, votacao } = estado;
  const { aoRemover, aoPular, aoMover, aoPausar, aoContinuar, aoEmbaralhar, aoRepetir } = acoes;
  // O "pular" desta pessoa vira um voto? A mesma regra do bot (votacao.js): votação ligada,
  // 3 ou mais na call, e a música não é dela nem da rádio.
  const pularViraVoto =
    atual && modos?.votacao && ouvintes > 2 && !atual.daRadio && atual.pedidoPorId !== eu;
  const jaVotei = Boolean(votacao?.votos.includes(eu));
  // Quem pode iniciar o arraste. Os listeners ficam só na alça (⠿), então:
  // - mouse: só começa depois de mover 5px (um clique simples na alça não vira arraste);
  // - toque: precisa segurar 150ms, senão o dedo deslizando é rolagem da página;
  // - teclado: espaço pega/solta, setas movem (acessibilidade).
  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // active = o item arrastado; over = o item em cima do qual ele foi solto (ids = uids)
  function aoSoltar({ active, over }) {
    if (!over || active.id === over.id) return; // soltou fora da lista ou no mesmo lugar

    const de = proximas.findIndex((musica) => musica.uid === active.id);
    const para = proximas.findIndex((musica) => musica.uid === over.id);
    // a fila mudou durante o arraste (ex.: a música saiu): não faz nada, o item volta
    if (de === -1 || para === -1) return;

    aoMover(de, para, active.id);
  }

  return (
    <>
      {atual && (
        <section
          className={['atual', pausado && 'pausada', encerrando && 'encerrando'].filter(Boolean).join(' ')}
          inert={encerrando || undefined}
        >
          <h2>{encerrando ? 'Fim' : pausado ? 'Pausada' : (tema?.textos?.tocandoAgora ?? 'Tocando agora')}</h2>
          <Disco capa={atual.capa} />
          {/* key: a cada música nova o texto nasce de novo e entra suave (App.css) */}
          <div className="atual-texto" key={atual.uid}>
            <p className="titulo">{atual.titulo}</p>
            <p className="detalhes">
              <em>{atual.autor}</em> · <QuemPediu musica={atual} />
            </p>
          </div>

          <BarraDeProgresso estado={estado} aoPosicionar={acoes.aoPosicionar} />

          <div className="controles">
            <button
              type="button"
              className="botao-icone"
              onClick={aoEmbaralhar}
              disabled={proximas.length < 2}
              aria-label="Embaralhar a fila"
              title="Embaralhar a fila"
            >
              <IconeEmbaralhar />
            </button>
            {/* a ação principal: pausar ou continuar, conforme o estado. O botão é um favo de mel */}
            <button
              type="button"
              className="botao-icone botao-tocar"
              onClick={() => (pausado ? aoContinuar(atual.uid) : aoPausar(atual.uid))}
              aria-label={pausado ? 'Continuar' : 'Pausar'}
              title={pausado ? 'Continuar' : 'Pausar'}
            >
              <Favo />
              {pausado ? <IconeTocar tamanho={24} /> : <IconePausar tamanho={24} />}
            </button>
            {/* com a votação valendo, o mesmo botão vota (e fica marcado depois do voto) */}
            <button
              type="button"
              className={jaVotei ? 'botao-icone ligado' : 'botao-icone'}
              onClick={() => aoPular(atual.uid)}
              disabled={jaVotei}
              aria-label={jaVotei ? 'Você já votou pra pular' : pularViraVoto ? 'Votar pra pular' : 'Pular música'}
              title={jaVotei ? 'Você já votou pra pular' : pularViraVoto ? 'Votar pra pular' : 'Pular música'}
            >
              <IconePular />
            </button>
            <button
              type="button"
              className={repetir === 'off' ? 'botao-icone' : 'botao-icone ligado'}
              onClick={() => aoRepetir(REPETIR[repetir].proximo)}
              aria-label={REPETIR[repetir].texto}
              aria-pressed={repetir !== 'off'}
              title={REPETIR[repetir].texto}
            >
              <IconeRepetir uma={repetir === 'track'} />
            </button>
          </div>

          {/* a votação em andamento: todo mundo na call vê a contagem subir */}
          {votacao && (
            <p className="votacao" role="status">
              <span className="votacao-urna" aria-hidden="true">
                {Array.from({ length: votacao.necessarios }, (_, i) => (
                  <span key={i} className={i < votacao.votos.length ? 'voto cheio' : 'voto'} />
                ))}
              </span>
              Votação pra pular: {votacao.votos.length} de {votacao.necessarios}
              {jaVotei && <em> · seu voto conta</em>}
            </p>
          )}

          {lateral}
        </section>
      )}

      <section className={encerrando ? 'fila encerrando' : 'fila'} inert={encerrando || undefined}>
        <div className="fila-cabecalho">
          <h2>A seguir</h2>
          {proximas.length > 0 && <span className="resumo">{resumoDaFila(proximas, modos?.filaJusta)}</span>}
        </div>
        {proximas.length === 0 ? (
          <p className="aviso">Nada na fila</p>
        ) : (
          <DndContext
            sensors={sensores}
            collisionDetection={closestCenter}
            modifiers={[soVertical]}
            onDragEnd={aoSoltar}
          >
            {/* items: os uids, na ordem da tela. É por eles que o dnd-kit acompanha cada item */}
            <SortableContext
              items={proximas.map((musica) => musica.uid)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="proximas">
                {proximas.map((musica, i) => (
                  // key = uid: cada ENTRADA da fila tem o seu, mesmo com a mesma música duas vezes.
                  // Com o índice, o React acharia que os itens trocaram de conteúdo ao arrastar.
                  <ItemFila
                    key={musica.uid}
                    musica={musica}
                    posicao={i}
                    minha={musica.pedidoPorId === eu}
                    aoRemover={aoRemover}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </section>
    </>
  );
}

// "pedida por Ana", ou o selo "da rádio" nas músicas que o modo rádio escolheu
function QuemPediu({ musica }) {
  if (!musica.daRadio) return <>pedida por {musica.pedidoPor}</>;
  return (
    <span className="selo-radio">
      <IconeRadio tamanho={14} /> da rádio
    </span>
  );
}

// "3 músicas · 11:42": quantas faltam e quanto tempo dá (as ao vivo não têm duração e ficam
// de fora da conta). Com a fila justa e mais de uma pessoa pedindo: "· revezando entre 3".
function resumoDaFila(proximas, filaJusta) {
  const quantas = `${proximas.length} ${proximas.length === 1 ? 'música' : 'músicas'}`;
  const total = proximas.reduce((soma, musica) => soma + (musica.aoVivo ? 0 : musica.duracao), 0);
  const pessoas = new Set(proximas.map((musica) => musica.pedidoPorId)).size;
  return [quantas, total > 0 && formatarDuracao(total), filaJusta && pessoas > 1 && `revezando entre ${pessoas}`]
    .filter(Boolean)
    .join(' · ');
}

// O disco do "Tocando agora": a capa da música vira o rótulo do vinil. Ele gira enquanto toca
// e para quando pausa, e o braço da agulha sai de cima do disco (os dois pelo CSS, a partir da
// classe .pausada da seção). É só enfeite: o leitor de tela ignora (o título já diz tudo).
function Disco({ capa }) {
  return (
    <div className="toca-discos" aria-hidden="true">
      <div className="disco">
        <div className="disco-rotulo">
          {/* sem capa: um rótulo de mel com a abelha, como um selo de gravadora */}
          {/* key: a capa nova aparece aos poucos em vez de trocar de uma vez */}
          {capa ? <img key={capa} src={capa} alt="" /> : <IconeAbelha tamanho={44} espessura={1.4} />}
        </div>
      </div>
      {/* o reflexo da luz fica parado enquanto o disco gira por baixo */}
      <div className="disco-brilho" />
      <div className="braco" />
    </div>
  );
}

// A barra de progresso da música atual. O bot só manda a posição quando algo muda (pausar,
// pular, mover...), então a barra anda sozinha aqui: posição recebida + tempo desde que chegou.
// Arrastando a bolinha (ou com as setas do teclado), a música vai pro ponto escolhido.
function BarraDeProgresso({ estado, aoPosicionar }) {
  const { atual, pausado, posicao, recebidoEm } = estado;
  const [agora, setAgora] = useState(() => Date.now());
  // Enquanto a pessoa arrasta: { ms, estadoDe } = a posição escolhida e de qual estado ela
  // partiu. Quando chega um estado novo (inclusive o da própria escolha), ela deixa de valer
  // e a barra volta a seguir o bot.
  const [escolha, setEscolha] = useState(null);
  const escolhida = escolha?.estadoDe === recebidoEm ? escolha.ms : null;

  // o relógio só precisa andar com a música tocando
  useEffect(() => {
    if (pausado) return;
    const timer = setInterval(() => setAgora(Date.now()), 500);
    return () => clearInterval(timer);
  }, [pausado]);

  // ao vivo não tem duração (nem dá pra adiantar): só o aviso
  if (atual.aoVivo) return <p className="progresso-ao-vivo">AO VIVO</p>;

  const duracao = atual.duracao;
  const tocando = pausado ? posicao : posicao + Math.max(0, agora - recebidoEm);
  const mostrada = Math.min(duracao, escolhida ?? tocando);

  async function soltar() {
    if (escolhida === null) return;
    const resposta = await aoPosicionar(atual.uid, escolhida);
    if (!resposta) setEscolha(null); // recusado (o App já mostrou o erro): volta pra posição real
  }

  return (
    <div className="progresso">
      <span className="tempo">{formatarDuracao(mostrada)}</span>
      <input
        type="range"
        min={0}
        max={duracao}
        step={1000}
        value={mostrada}
        onChange={(evento) => setEscolha({ ms: Number(evento.target.value), estadoDe: recebidoEm })}
        onPointerUp={soltar}
        onKeyUp={soltar}
        aria-label="Posição da música"
        aria-valuetext={`${formatarDuracao(mostrada)} de ${formatarDuracao(duracao)}`}
        // a parte já tocada é pintada pelo CSS a partir desta porcentagem
        style={{ '--preenchido': `${duracao ? (mostrada / duracao) * 100 : 0}%` }}
      />
      <span className="tempo">{exibirDuracao(atual)}</span>
    </div>
  );
}

// Uma música da lista de próximas. useSortable liga o item ao dnd-kit:
// setNodeRef = o elemento que se move; setActivatorNodeRef + listeners = a alça que inicia o arraste.
// minha: quem está olhando pediu esta música (ganha uma marca de mel na margem)
function ItemFila({ musica, posicao, minha, aoRemover }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: musica.uid });

  // o dnd-kit calcula o deslocamento; aqui ele vira CSS
  const estilo = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={estilo}
      className={[isDragging && 'arrastando', minha && 'minha'].filter(Boolean).join(' ') || undefined}
    >
      {/* só a alça inicia o arraste: assim ele não briga com a lixeira nem com a rolagem */}
      <button
        type="button"
        className="botao-icone alca"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Arrastar ${musica.titulo} para mudar a ordem`}
        title="Arrastar para mudar a ordem"
      >
        <IconeArrastar />
      </button>
      <div className="info">
        {/* como num programa impresso: título ........ duração */}
        <span className="linha-titulo">
          <span className="titulo">{musica.titulo}</span>
          <span className="pontilhado" aria-hidden="true" />
          <span className="duracao">{exibirDuracao(musica)}</span>
        </span>
        <span className="detalhes">
          <em>{musica.autor}</em> · <QuemPediu musica={musica} />
        </span>
      </div>
      <button
        type="button"
        className="botao-icone remover"
        onClick={() => aoRemover(posicao, musica.uid)}
        aria-label={`Remover ${musica.titulo}`}
        title="Remover da fila"
      >
        <IconeRemover />
      </button>
    </li>
  );
}
