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
import { exibirDuracao } from './formatar.js';
import { IconeArrastar, IconeMusica, IconePular, IconeRemover } from './Icones.jsx';

// a lista é vertical: o item arrastado só anda pra cima e pra baixo
// (um "modifier" do dnd-kit recebe o deslocamento e devolve o deslocamento ajustado)
const soVertical = ({ transform }) => ({ ...transform, x: 0 });

// Mostra a música atual e a lista das próximas (que dá pra reordenar arrastando).
// Recebe os dados prontos por props: quem fala com o socket é o App.
// aoRemover(posicao, uid), aoPular(uid) e aoMover(de, para, uid) também vêm do App,
// que trata a resposta e os erros.
export default function Fila({ atual, proximas, aoRemover, aoPular, aoMover }) {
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
        <section className="atual">
          <h2>Tocando agora</h2>
          <div className="atual-corpo">
            {atual.capa ? (
              <img className="capa capa-grande" src={atual.capa} alt="" />
            ) : (
              <div className="capa capa-grande capa-vazia">
                <IconeMusica tamanho={28} />
              </div>
            )}
            <div className="info">
              <p className="titulo">{atual.titulo}</p>
              <p className="detalhes">
                {atual.autor} · {exibirDuracao(atual)} · pedida por {atual.pedidoPor}
              </p>
            </div>
            <button
              type="button"
              className="botao-icone botao-principal"
              onClick={() => aoPular(atual.uid)}
              aria-label="Pular música"
              title="Pular música"
            >
              <IconePular tamanho={22} />
            </button>
          </div>
        </section>
      )}

      <section>
        <h2>Próximas</h2>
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
                  <ItemFila key={musica.uid} musica={musica} posicao={i} aoRemover={aoRemover} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </section>
    </>
  );
}

// Uma música da lista de próximas. useSortable liga o item ao dnd-kit:
// setNodeRef = o elemento que se move; setActivatorNodeRef + listeners = a alça que inicia o arraste.
function ItemFila({ musica, posicao, aoRemover }) {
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
    <li ref={setNodeRef} style={estilo} className={isDragging ? 'arrastando' : undefined}>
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
        <span className="titulo">{musica.titulo}</span>
        <span className="detalhes">
          {musica.autor} · {exibirDuracao(musica)} · pedida por {musica.pedidoPor}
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
