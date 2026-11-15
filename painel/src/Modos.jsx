// Os modos da call: fila justa, votação pra pular e modo rádio (ver src/preferencias.js no bot).
// Valem pra call inteira e ficam salvos no servidor do Discord: quem muda, muda pra todo mundo
// (e os outros recebem um aviso dizendo quem mudou).
// Cada modo é uma "caixinha de marcar" de formulário impresso: vazia ou cheia de mel.
//   modos:  { filaJusta, votacao, radio } -> true/false, vindo do estado do bot
//   aoMudar(modo, ligado): o App pede ao bot (e mostra o erro, se der)

// a mesma ordem e os mesmos nomes do bot (MODOS no preferencias.js)
const MODOS = [
  { modo: 'filaJusta', nome: 'Fila justa', explicacao: 'as músicas se revezam entre quem pediu' },
  { modo: 'votacao', nome: 'Votação pra pular', explicacao: 'com 3 ou mais na call, pular precisa da maioria' },
  { modo: 'radio', nome: 'Modo rádio', explicacao: 'quando a fila acaba, continuo com músicas parecidas' },
];

export default function Modos({ modos, aoMudar }) {
  return (
    <section className="modos" aria-labelledby="titulo-modos">
      <h2 id="titulo-modos">Modos da call</h2>
      <ul>
        {MODOS.map(({ modo, nome, explicacao }) => (
          <li key={modo}>
            <button
              type="button"
              className="modo"
              aria-pressed={Boolean(modos?.[modo])}
              onClick={() => aoMudar(modo, !modos?.[modo])}
            >
              <span className="modo-caixa" aria-hidden="true" />
              <span className="modo-texto">
                <span className="modo-nome">{nome}</span>
                <span className="modo-explicacao">{explicacao}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
