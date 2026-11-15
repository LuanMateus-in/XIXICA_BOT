import { useEffect, useRef, useState } from 'react';
import { formatarTempo, haQuanto, partesDoTempo } from './formatar.js';
import { IconeAbelha, IconeCarregando, IconeFechar, IconeRadio, IconeTocarDeNovo } from './Icones.jsx';

// "tocar de novo" busca a música no YouTube outra vez: pode demorar como uma busca
const TEMPO_LIMITE_TOCAR = 15000;

// os períodos do bot (PERIODOS no historico.js)
const PERIODOS = [
  { periodo: 'call', nome: 'Esta call' },
  { periodo: 'semana', nome: '7 dias' },
  { periodo: 'tudo', nome: 'Sempre' },
];

// A retrospectiva: o que tocou, as mais tocadas e quem mais pediu, numa janela por cima do
// painel (o <dialog> do navegador: Esc fecha, e o foco fica dentro dela enquanto está aberta).
// Os números vêm prontos do bot (ação 'historico'); daqui dá pra pôr qualquer música de volta
// na fila ('tocarDeNovo').
//   aberta / aoFechar: quem abre é o botão do cabeçalho (App)
//   pedir, aoSucesso:  os do App (ele mostra os erros)
//   atualId:           o uid da música atual: quando muda, os números são pedidos de novo
export default function Retrospectiva({ aberta, aoFechar, pedir, aoSucesso, atualId }) {
  const janela = useRef(null);
  const [periodo, setPeriodo] = useState('call');
  // A última resposta do bot e de qual pedido ela é ("período:música atual"). Se o pedido de
  // agora é outro, a resposta é velha: ela continua na tela, esmaecida, até a nova chegar
  // (resumo = null só antes da primeira resposta, quando aparece o "carregando").
  const [resposta, setResposta] = useState({ pedido: null, resumo: null });
  const pedidoAtual = `${periodo}:${atualId}`;
  const { resumo } = resposta;
  const esperando = resposta.pedido !== pedidoAtual;
  // o pedir do App muda a cada desenho dele: o efeito usa sempre o mais novo, sem repetir o pedido
  const pedirAtual = useRef(pedir);
  useEffect(() => {
    pedirAtual.current = pedir;
  });
  // o id da entrada sendo posta na fila (trava os botões até o bot responder)
  const [tocando, setTocando] = useState(null);

  // o <dialog> abre e fecha pelos métodos dele (showModal escurece o fundo e prende o foco)
  useEffect(() => {
    const dialogo = janela.current;
    if (aberta && !dialogo.open) dialogo.showModal();
    if (!aberta && dialogo.open) dialogo.close();
  }, [aberta]);

  // aberta: pede os números do período (e de novo quando troca o período ou a música atual)
  useEffect(() => {
    if (!aberta) return;
    let cancelado = false; // trocou de período antes da resposta: só a última vale
    pedirAtual.current('historico', { periodo }).then((recebida) => {
      if (!cancelado && recebida) setResposta({ pedido: pedidoAtual, resumo: recebida.resumo });
    });
    return () => {
      cancelado = true;
    };
  }, [aberta, periodo, pedidoAtual]);

  async function tocarDeNovo(id) {
    if (tocando) return;
    setTocando(id);
    const resposta = await pedir('tocarDeNovo', { id }, TEMPO_LIMITE_TOCAR);
    setTocando(null);
    if (!resposta) return;
    aoSucesso(
      resposta.posicao > 0
        ? `"${resposta.titulo}" voltou pra fila (${resposta.posicao}ª)`
        : `Tocando de novo: "${resposta.titulo}"`,
    );
  }

  return (
    // onClose: o Esc do navegador também fecha (e avisa o App)
    // onClick no fundo escuro (fora da caixa) fecha também
    <dialog
      ref={janela}
      className="retrospectiva"
      aria-labelledby="titulo-retrospectiva"
      onClose={aoFechar}
      onClick={(evento) => evento.target === janela.current && aoFechar()}
    >
      <div className="retrospectiva-caixa">
        <header className="retrospectiva-topo">
          <h2 id="titulo-retrospectiva">Retrospectiva</h2>
          <button type="button" className="botao-icone fechar" onClick={aoFechar} aria-label="Fechar" title="Fechar">
            <IconeFechar />
          </button>
        </header>

        <div className="periodos" role="group" aria-label="Período">
          {PERIODOS.map(({ periodo: valor, nome }) => (
            <button
              key={valor}
              type="button"
              aria-pressed={periodo === valor}
              onClick={() => setPeriodo(valor)}
            >
              {nome}
            </button>
          ))}
        </div>

        {resumo === null ? (
          <p className="aviso carregando">
            <IconeCarregando className="girando" /> Folheando o caderno...
          </p>
        ) : (
          <div className={esperando ? 'retrospectiva-conteudo esperando' : 'retrospectiva-conteudo'} aria-busy={esperando}>
            {resumo.recentes.length === 0 ? (
              <div className="vazio">
                <IconeAbelha tamanho={40} espessura={1.2} className="ornamento" />
                <p>Nada tocou nesse período</p>
              </div>
            ) : (
              <ConteudoDoResumo resumo={resumo} tocando={tocando} aoTocarDeNovo={tocarDeNovo} />
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}

function ConteudoDoResumo({ resumo, tocando, aoTocarDeNovo }) {
  const { musicas, tempo, maisTocadas, quemMaisPediu, recentes } = resumo;
  // a barra de quem mais pediu é proporcional a quem pediu mais
  const maximo = Math.max(1, ...quemMaisPediu.map((pessoa) => pessoa.musicas));
  const [tempoNumero, tempoUnidade] = partesDoTempo(tempo);

  return (
    <>
      {/* os dois números grandes, como a manchete do caderno */}
      <p className="manchete">
        <span>
          <strong>{musicas}</strong> {musicas === 1 ? 'música' : 'músicas'}
        </span>
        <span className="manchete-separador" aria-hidden="true">✦</span>
        <span>
          <strong>{tempoNumero}</strong> {tempoUnidade} de som
        </span>
      </p>

      {maisTocadas.length > 0 && (
        <section>
          <h3>Mais tocadas</h3>
          <ol className="ranking">
            {maisTocadas.map(({ id, musica, vezes }) => (
              <li key={id}>
                <Capinha src={musica.capa} />
                <div className="info">
                  <span className="titulo">{musica.titulo}</span>
                  <span className="detalhes">{musica.autor}</span>
                </div>
                <span className="vezes">{vezes}×</span>
                <BotaoTocarDeNovo id={id} titulo={musica.titulo} tocando={tocando} aoTocarDeNovo={aoTocarDeNovo} />
              </li>
            ))}
          </ol>
        </section>
      )}

      {quemMaisPediu.length > 0 && (
        <section>
          <h3>Quem mais pediu</h3>
          <ul className="quem-pediu">
            {quemMaisPediu.map(({ nome, musicas: quantas, tempo: tempoDela }) => (
              <li key={nome}>
                <span className="quem-pediu-nome">{nome}</span>
                {/* um filete de mel do tamanho da participação */}
                <span className="quem-pediu-barra" aria-hidden="true">
                  <span style={{ width: `${(quantas / maximo) * 100}%` }} />
                </span>
                <span className="quem-pediu-numeros">
                  {quantas} · {formatarTempo(tempoDela)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Tocou há pouco</h3>
        <ul className="recentes">
          {recentes.map(({ id, musica, pedidoPor, daRadio, quando, contou }) => (
            <li key={id} className={contou ? undefined : 'pulada'}>
              <div className="info">
                <span className="titulo">{musica.titulo}</span>
                <span className="detalhes">
                  {daRadio ? (
                    <span className="selo-radio">
                      <IconeRadio tamanho={13} /> da rádio
                    </span>
                  ) : (
                    <>pedida por {pedidoPor}</>
                  )}
                  {' · '}
                  {haQuanto(quando)}
                  {!contou && ' · pulada'}
                </span>
              </div>
              <BotaoTocarDeNovo id={id} titulo={musica.titulo} tocando={tocando} aoTocarDeNovo={aoTocarDeNovo} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function BotaoTocarDeNovo({ id, titulo, tocando, aoTocarDeNovo }) {
  return (
    <button
      type="button"
      className="botao-icone tocar-de-novo"
      onClick={() => aoTocarDeNovo(id)}
      disabled={tocando !== null}
      aria-label={`Tocar de novo: ${titulo}`}
      title="Pôr na fila de novo"
    >
      {tocando === id ? <IconeCarregando className="girando" /> : <IconeTocarDeNovo />}
    </button>
  );
}

function Capinha({ src }) {
  return src ? (
    <img className="capa capinha" src={src} alt="" loading="lazy" />
  ) : (
    <div className="capa capinha capa-vazia">
      <IconeAbelha tamanho={18} espessura={1.6} />
    </div>
  );
}
