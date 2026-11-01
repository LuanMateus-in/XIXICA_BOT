import { exibirDuracao } from './formatar.js';
import { IconeMusica, IconePular, IconeRemover } from './Icones.jsx';

// Mostra a música atual e a lista das próximas.
// Recebe os dados prontos por props: quem fala com o socket é o App.
// aoRemover(posicao, id) e aoPular(id) também vêm do App, que trata a resposta e os erros.
export default function Fila({ atual, proximas, aoRemover, aoPular }) {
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
              onClick={() => aoPular(atual.id)}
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
          <ol className="proximas">
            {proximas.map((musica, i) => (
              // id + índice: o id sozinho repete se a mesma música estiver duas vezes.
              // Ainda depende do índice, então ao arrastar (Etapa 6) vamos precisar de algo melhor.
              <li key={`${musica.id}-${i}`}>
                <div className="info">
                  <span className="titulo">{musica.titulo}</span>
                  <span className="detalhes">
                    {musica.autor} · {exibirDuracao(musica)} · pedida por {musica.pedidoPor}
                  </span>
                </div>
                <button
                  type="button"
                  className="botao-icone remover"
                  onClick={() => aoRemover(i, musica.id)}
                  aria-label={`Remover ${musica.titulo}`}
                  title="Remover da fila"
                >
                  <IconeRemover />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
