import { exibirDuracao } from './formatar.js';

// Mostra a música atual e a lista das próximas.
// Recebe os dados prontos por props: quem fala com o socket é o App.
export default function Fila({ atual, proximas }) {
  return (
    <>
      {atual && (
        <section className="atual">
          <h2>Tocando agora</h2>
          <p className="titulo">{atual.titulo}</p>
          <p className="detalhes">
            {atual.autor} · {exibirDuracao(atual)} · pedida por {atual.pedidoPor}
          </p>
        </section>
      )}

      <section>
        <h2>Próximas</h2>
        {proximas.length === 0 ? (
          <p className="aviso">Nada na fila</p>
        ) : (
          <ol className="proximas">
            {proximas.map((musica, i) => (
              // índice como key: funciona pra exibir, mas ao arrastar (Etapa 6)
              // o React confunde os itens. Lá vamos precisar de um id estável.
              <li key={i}>
                <span className="titulo">{musica.titulo}</span>
                <span className="detalhes">
                  {musica.autor} · {exibirDuracao(musica)} · pedida por {musica.pedidoPor}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
