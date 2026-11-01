import { useState } from 'react';
import { exibirDuracao } from './formatar.js';
import { IconeAdicionar, IconeBuscar, IconeCarregando, IconeMusica } from './Icones.jsx';

// a busca no YouTube pode demorar mais que as outras ações
const TEMPO_LIMITE_BUSCA = 15000;

// Caixa de busca: lista os resultados e deixa a pessoa escolher qual entra na fila.
// pedir vem do App (ele mostra os erros; aqui só tratamos o caso de sucesso).
// naCall: sem o bot na call a busca sempre falharia, então ela fica desativada com o aviso.
export default function Busca({ pedir, naCall }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [adicionando, setAdicionando] = useState(false); // trava os botões até o bot responder

  // busca só ao enviar o formulário (Enter ou botão), não a cada tecla:
  // senão cada letra digitada viraria uma busca no YouTube
  async function aoBuscar(evento) {
    evento.preventDefault(); // sem isso o navegador recarrega a página ao enviar o form
    if (!texto.trim() || buscando) return;

    setBuscando(true);
    const resposta = await pedir('buscar', { texto }, TEMPO_LIMITE_BUSCA);
    setBuscando(false);
    // se deu erro, o pedir já mostrou; os resultados antigos continuam na tela
    if (resposta) setResultados(resposta.resultados);
  }

  // o servidor guardou os resultados: mandamos só o índice + o id que estamos vendo
  // (se a pessoa buscou de novo e a lista mudou, o servidor recusa em vez de adicionar a errada)
  async function aoAdicionar(indice, id) {
    if (adicionando) return; // clique duplo: o primeiro pedido ainda está em andamento

    setAdicionando(true);
    const resposta = await pedir('adicionar', { indice, id });
    setAdicionando(false);
    // Uma música por busca: escolheu, a busca fecha e o painel volta pra fila.
    // Se deu erro, o pedir já mostrou e a lista continua na tela pra tentar de novo.
    if (resposta) {
      setResultados([]);
      setTexto('');
    }
  }

  return (
    <section className="busca">
      <form onSubmit={aoBuscar}>
        {/* a lupa fica desenhada dentro do campo (posicionada pelo CSS) */}
        <div className="campo-busca">
          <IconeBuscar />
          <input
            type="search"
            value={texto}
            onChange={(evento) => setTexto(evento.target.value)}
            placeholder={
              naCall ? 'Buscar música ou colar link do YouTube' : 'Chame o bot na call com /painel para buscar'
            }
            aria-label="Buscar música"
            maxLength={200}
            disabled={!naCall}
          />
        </div>
        <button
          type="submit"
          className="botao-buscar"
          disabled={buscando || !naCall}
          aria-label={buscando ? 'Buscando' : undefined}
        >
          {buscando ? <IconeCarregando className="girando" /> : 'Buscar'}
        </button>
      </form>

      {/* depois de escolher uma música a lista some (ver aoAdicionar);
          se o bot sair da call, também (adicionar falharia) */}
      {naCall && resultados.length > 0 && (
        <ul className="resultados">
          {resultados.map((r, i) => (
            <li key={`${r.id}-${i}`}>
              {r.capa ? (
                <img className="capa" src={r.capa} alt="" loading="lazy" />
              ) : (
                <div className="capa capa-vazia">
                  <IconeMusica tamanho={18} />
                </div>
              )}
              <div className="info">
                <span className="titulo">{r.titulo}</span>
                <span className="detalhes">
                  {r.autor} · {exibirDuracao(r)}
                </span>
              </div>
              <button
                type="button"
                className="botao-icone botao-principal"
                onClick={() => aoAdicionar(i, r.id)}
                disabled={adicionando}
                aria-label={`Adicionar ${r.titulo} à fila`}
                title="Adicionar à fila"
              >
                <IconeAdicionar tamanho={22} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
