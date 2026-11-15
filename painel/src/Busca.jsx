import { useState } from 'react';
import { exibirDuracao } from './formatar.js';
import { Favo, IconeAbelha, IconeAdicionar, IconeBuscar, IconeCarregando } from './Icones.jsx';

// a busca no YouTube pode demorar mais que as outras ações (e uma playlist grande, mais ainda)
const TEMPO_LIMITE_BUSCA = 15000;

// Caixa de busca: mostra o que o servidor encontrou e deixa a pessoa escolher o que entra na fila.
// Dois formatos de resultado:
//   busca    -> lista de até 10 músicas, cada uma com o seu "+"
//   playlist -> um cartão com "Adicionar todas (N)" e, se o link era de um vídeo dentro da
//               playlist, também "Só esta música"
// pedir vem do App (ele mostra os erros; aqui só tratamos o caso de sucesso).
// naCall: sem o bot na call a busca sempre falharia, então ela fica desativada com o aviso.
// aoSucesso: mostra um aviso verde no App (ex.: "25 músicas adicionadas").
export default function Busca({ pedir, naCall, aoSucesso }) {
  const [texto, setTexto] = useState('');
  // a resposta da última busca: { tipo, idBusca, resultados | playlist } ou null
  const [resultado, setResultado] = useState(null);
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
    // se deu erro, o pedir já mostrou; o resultado antigo continua na tela
    if (resposta) setResultado(resposta);
  }

  // Envia uma ação sobre o resultado na tela. Todas mandam o idBusca dele: se a pessoa buscou
  // de novo nesse meio-tempo, o servidor recusa ("os resultados mudaram") em vez de adicionar
  // algo de uma lista que já não é a atual. Deu certo: a busca fecha e o painel volta pra fila.
  async function enviar(nome, dados) {
    if (adicionando) return null; // clique duplo: o primeiro pedido ainda está em andamento

    setAdicionando(true);
    const resposta = await pedir(nome, { idBusca: resultado.idBusca, ...dados });
    setAdicionando(false);
    // se deu erro, o pedir já mostrou e o resultado continua na tela pra tentar de novo
    if (resposta) {
      setResultado(null);
      setTexto('');
    }
    return resposta;
  }

  // Um item da lista, ou o "só esta música" da playlist (que é o item 0 dessa busca).
  // Com a fila justa a música nem sempre vai pro fim: o aviso diz onde ela entrou.
  async function aoAdicionar(indice, id) {
    const resposta = await enviar('adicionar', { indice, id });
    if (resposta?.posicao > 0) aoSucesso(`Entrou na fila: ${resposta.posicao}ª`);
  }

  async function aoAdicionarPlaylist() {
    const resposta = await enviar('adicionarPlaylist');
    if (!resposta) return;
    const { adicionadas, total } = resposta;
    aoSucesso(
      adicionadas < total
        ? `${adicionadas} de ${total} músicas adicionadas (limite atingido)`
        : `${adicionadas} músicas adicionadas`,
    );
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
              naCall
                ? 'Buscar música ou colar link (vídeo ou playlist)'
                : 'Chame o bot na call com /tocar para buscar'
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

      {/* depois de adicionar, o resultado some (ver enviar);
          se o bot sair da call, também (adicionar falharia) */}
      {naCall && resultado?.tipo === 'busca' && (
        <ListaResultados
          resultados={resultado.resultados}
          aoAdicionar={aoAdicionar}
          adicionando={adicionando}
        />
      )}
      {naCall && resultado?.tipo === 'playlist' && (
        <CartaoPlaylist
          playlist={resultado.playlist}
          aoAdicionarTodas={aoAdicionarPlaylist}
          aoAdicionarSelecionada={() => aoAdicionar(0, resultado.playlist.selecionada.id)}
          adicionando={adicionando}
        />
      )}
    </section>
  );
}

// a capa de uma música, ou a abelha quando ela não tem imagem
function Capa({ src, className = '' }) {
  return src ? (
    <img className={`capa ${className}`} src={src} alt="" loading="lazy" />
  ) : (
    <div className={`capa capa-vazia ${className}`}>
      <IconeAbelha tamanho={22} espessura={1.6} />
    </div>
  );
}

// resultado de uma busca por texto: até 10 músicas, cada uma com o seu "+"
function ListaResultados({ resultados, aoAdicionar, adicionando }) {
  return (
    <ul className="resultados">
      {resultados.map((r, i) => (
        // --i: a posição, pra cada resultado entrar um tiquinho depois do anterior (App.css)
        <li key={`${r.id}-${i}`} style={{ '--i': i }}>
          <Capa src={r.capa} />
          <div className="info">
            <span className="titulo">{r.titulo}</span>
            <span className="detalhes">
              {r.autor} · {exibirDuracao(r)}
            </span>
          </div>
          {/* o "+" num favo contornado, que enche de mel ao passar o mouse */}
          <button
            type="button"
            className="botao-icone botao-favo"
            onClick={() => aoAdicionar(i, r.id)}
            disabled={adicionando}
            aria-label={`Adicionar ${r.titulo} à fila`}
            title="Adicionar à fila"
          >
            <Favo />
            <IconeAdicionar tamanho={18} />
          </button>
        </li>
      ))}
    </ul>
  );
}

// resultado de um link de playlist: nome, quantidade, prévia e os botões
function CartaoPlaylist({ playlist, aoAdicionarTodas, aoAdicionarSelecionada, adicionando }) {
  const { nome, capa, total, vaoEntrar, primeiras, selecionada } = playlist;
  return (
    <div className="playlist">
      <div className="playlist-cabecalho">
        <Capa src={capa} className="capa-grande" />
        <div className="info">
          <span className="rotulo">Playlist</span>
          <span className="titulo">{nome}</span>
          <span className="detalhes">
            {total} {total === 1 ? 'música' : 'músicas'}
            {vaoEntrar < total && ` · só as primeiras ${vaoEntrar} vão entrar`}
          </span>
        </div>
      </div>

      {/* prévia: as primeiras músicas, pra pessoa ver o que vai entrar */}
      <ol className="playlist-previa">
        {primeiras.map((m, i) => (
          <li key={`${m.id}-${i}`}>
            <span className="titulo">{m.titulo}</span>
          </li>
        ))}
        {total > primeiras.length && <li className="aviso">e mais {total - primeiras.length}…</li>}
      </ol>

      <div className="playlist-acoes">
        {/* link de um vídeo dentro da playlist: a pessoa provavelmente queria só ele */}
        {selecionada && (
          <button
            type="button"
            className="botao-texto botao-principal"
            onClick={aoAdicionarSelecionada}
            disabled={adicionando}
            title={selecionada.titulo}
          >
            <IconeAdicionar tamanho={18} />
            <span className="botao-texto-rotulo">Só esta música: {selecionada.titulo}</span>
          </button>
        )}
        <button
          type="button"
          className={`botao-texto ${selecionada ? '' : 'botao-principal'}`}
          onClick={aoAdicionarTodas}
          disabled={adicionando}
        >
          <IconeAdicionar tamanho={18} />
          <span className="botao-texto-rotulo">Adicionar todas ({vaoEntrar})</span>
        </button>
      </div>
    </div>
  );
}
