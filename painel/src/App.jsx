import { useEffect, useMemo, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { socket } from './socket.js';
import Busca from './Busca.jsx';
import Fila from './Fila.jsx';
import { IconeAbelha } from './Icones.jsx';
import { ChuvaDeEmojis, FaixaDoTema, FundoDoTema } from './Tema.jsx';
import { TEMAS_DO_PROJETO, acharTema, useAplicarTema, useTemaComSaida } from './temas.js';
import './App.css';
import './temas.css';

// O estado que o bot manda, mais a hora em que chegou: a barra de progresso anda a partir dela
// (o bot só manda a posição quando algo muda, não a cada segundo)
const comHorario = (estado) => ({ ...estado, recebidoEm: Date.now() });

export default function App() {
  const [fila, setFila] = useState(null);       // null = ainda não recebi nada
  const [conectado, setConectado] = useState(false);
  // quem está logado: undefined = ainda perguntando ao servidor; null = não logado; { nome }
  const [usuario, setUsuario] = useState(undefined);
  // o /auth/eu não respondeu (bot fora do ar): mostra "tentar de novo" em vez do login
  const [semResposta, setSemResposta] = useState(false);
  // a conexão foi recusada porque a pessoa não está na call do bot: a mensagem do servidor, ou null
  const [foraDaCall, setForaDaCall] = useState(null);
  // mensagem que aparece no topo e some sozinha: { texto, tipo } ou null. Tipos:
  //   'erro'    -> uma ação SUA falhou (vermelho)
  //   'sucesso' -> uma ação sua deu certo e vale confirmar (verde, ex.: "25 músicas adicionadas")
  //   'aviso'   -> um acontecimento do bot pra todo mundo (neutro, ex.: "não consegui tocar X")
  const [mensagem, setMensagem] = useState(null);
  const timerMensagem = useRef(null);           // useRef: guarda o timer sem redesenhar a tela
  // as piadas internas (temas.json do servidor, só depois do login); as do projeto estão no temas.js
  const [temasPrivados, setTemasPrivados] = useState([]);

  // Tema especial: a música atual é uma das "especiais"? Então o painel muda de cara até ela sair.
  // As piadas internas vêm primeiro: se as duas listas pegarem a mesma música, vale a de vocês.
  const tema = useMemo(
    () => acharTema(fila?.atual, [...temasPrivados, ...TEMAS_DO_PROJETO]),
    [fila?.atual, temasPrivados],
  );
  // pausada, o que sacode e o que cai param (a música especial continua sendo a atual)
  // temaVisivel: o tema na tela, que fica mais um instante depois que a música sai (o fade de
  // saída). As peças visuais usam ele; os textos usam o tema da música atual, que muda na hora.
  const { temaVisivel, saindo } = useTemaComSaida(tema);
  useAplicarTema(temaVisivel, Boolean(tema) && !fila?.pausado, saindo);

  // mostra por 4 segundos; uma mensagem nova substitui a anterior e reinicia a contagem
  function mostrarMensagem(texto, tipo) {
    clearTimeout(timerMensagem.current);
    setMensagem({ texto, tipo });
    timerMensagem.current = setTimeout(() => setMensagem(null), 4000);
  }
  const mostrarErro = (texto) => mostrarMensagem(texto, 'erro');
  const mostrarSucesso = (texto) => mostrarMensagem(texto, 'sucesso');

  // Pede uma ação ao bot e devolve uma Promise com a resposta (o acknowledgement do servidor).
  // Deu certo: resolve com a resposta ({ ok: true, ...dados }).
  // Deu errado: o PRÓPRIO pedir mostra o erro e resolve com null. Assim existe um lugar só
  // que exibe erros, e quem chama sem await (os botões ✕ e Pular) não gera "unhandled rejection".
  // Quem precisa da resposta faz: const r = await pedir(...); if (!r) return;
  // tempoLimite: se o bot não responder (ex.: caiu no meio), avisa em vez de ficar esperando
  function pedir(nome, dados, tempoLimite = 5000) {
    return new Promise((resolve) => {
      socket.timeout(tempoLimite).emit(nome, dados, (erroDeTempo, resposta) => {
        if (erroDeTempo) {
          mostrarErro('O bot não respondeu, tente de novo');
          resolve(null);
        } else if (!resposta.ok) {
          mostrarErro(resposta.erro);
          resolve(null);
        } else {
          // ações como remover/pular não precisam disso: a fila nova chega pelo evento 'fila'
          resolve(resposta);
        }
      });
    });
  }

  // posicao começa em 0; o uid é da ENTRADA que a pessoa está vendo nessa posição
  // (o servidor confere, pra não mexer na música errada se a fila mudou)
  const aoRemover = (posicao, uid) => pedir('remover', { posicao, uid });
  const aoPular = (uid) => pedir('pular', { uid });
  const aoPausar = (uid) => pedir('pausar', { uid });
  const aoContinuar = (uid) => pedir('continuar', { uid });
  // posicao em ms; devolve a Promise do pedir (a barra volta pro lugar se for recusado)
  const aoPosicionar = (uid, posicao) => pedir('posicionar', { uid, posicao });
  const aoRepetir = (modo) => pedir('repetir', { modo });
  async function aoEmbaralhar() {
    if (await pedir('embaralhar')) mostrarSucesso('Fila embaralhada');
  }

  // Arrastar com atualização otimista: a ordem nova aparece NA HORA pra quem arrastou,
  // sem esperar o servidor (senão o item "pula de volta" por um instante antes de ir pro lugar).
  async function aoMover(de, para, uid) {
    // forma funcional: parte do estado mais recente, mesmo que um 'fila' tenha acabado de chegar
    setFila((anterior) =>
      anterior && { ...anterior, proximas: arrayMove(anterior.proximas, de, para) },
    );

    const resposta = await pedir('mover', { de, para, uid });
    if (!resposta) {
      // O servidor recusou (o pedir já mostrou o erro) e a tela está com uma ordem que não
      // existe. Não dá pra só restaurar uma cópia de antes: se um 'fila' legítimo chegou nesse
      // meio-tempo (ex.: outra música começou), apagaria a verdade com dados velhos.
      // A fonte da verdade é o servidor: a ação 'estado' devolve a fila atual só pra quem pediu.
      const atual = await pedir('estado');
      if (atual) setFila(comHorario(atual.estado));
      // se até isso falhar, o próximo 'fila' do servidor corrige a tela
    }
  }

  // ao sair da página, cancela o timer pendente do erro
  useEffect(() => () => clearTimeout(timerMensagem.current), []);

  // os ouvintes do socket ficam registrados desde o início; ele só conecta depois do login
  useEffect(() => {

    // Roda a CADA conexão, inclusive nas reconexões. Não precisa pedir pra entrar na sala:
    // o servidor confere o login e a call, coloca o socket na sala e manda a fila sozinho.
    function aoConectar() {
      setConectado(true);
      setForaDaCall(null);
    }
    function aoDesconectar() {
      setConectado(false);
      // esquece a fila velha: ao reconectar mostra "Carregando a fila..." até a nova chegar,
      // em vez de piscar a fila de antes da queda
      setFila(null);
    }
    // A conexão foi recusada ou não chegou no bot:
    // - o servidor recusou (o middleware manda data.motivo). Recusa NÃO reconecta sozinha:
    //   'login' -> a sessão acabou: volta pro botão "Entrar com Discord";
    //   'call'  -> logado, mas fora da call do bot: mostra a mensagem e um "Tentar de novo";
    // - o bot está fora do ar (erro de rede, sem data): o Socket.IO continua tentando
    //   sozinho, e a tela segue em "Conectando ao bot...".
    function aoFalharConexao(erro) {
      if (erro.data?.motivo === 'login') setUsuario(null);
      if (erro.data?.motivo === 'call') setForaDaCall(erro.message);
    }
    function aoReceberFila(estado) {
      setFila(comHorario(estado));
    }
    // acontecimento do bot pra todo mundo (o 'fila' é estado; o 'aviso' só aparece e some)
    function aoReceberAviso(texto) {
      mostrarMensagem(texto, 'aviso');
    }
    // as piadas internas do temas.json (o servidor manda logo depois de conectar)
    function aoReceberTemas(lista) {
      setTemasPrivados(Array.isArray(lista) ? lista : []);
    }

    socket.on('connect', aoConectar);
    socket.on('disconnect', aoDesconectar);
    socket.on('connect_error', aoFalharConexao);
    socket.on('fila', aoReceberFila);
    socket.on('aviso', aoReceberAviso);
    socket.on('temas', aoReceberTemas);

    // se o socket conectou antes deste efeito rodar, o 'connect' já passou e não vem de novo
    if (socket.connected) aoConectar();

    // limpeza: sem ela, o StrictMode (que roda o efeito 2x em desenvolvimento)
    // deixaria ouvintes em dobro e tudo chegaria duas vezes
    return () => {
      socket.off('connect', aoConectar);
      socket.off('disconnect', aoDesconectar);
      socket.off('connect_error', aoFalharConexao);
      socket.off('fila', aoReceberFila);
      socket.off('aviso', aoReceberAviso);
      socket.off('temas', aoReceberTemas);
    };
  }, []);

  // Ao abrir: "estou logado?". O cookie é httpOnly (o JavaScript não lê), então quem
  // responde é o servidor. Logado: conecta o socket. Não logado (401): mostra o botão de login.
  useEffect(() => {
    let cancelado = false; // o StrictMode roda o efeito 2x: só a última resposta vale
    fetch('/auth/eu')
      .then(async (resposta) => {
        if (cancelado) return;
        if (resposta.status === 401) return setUsuario(null);
        if (!resposta.ok) return setSemResposta(true);
        setUsuario(await resposta.json());
        socket.connect();
      })
      .catch(() => !cancelado && setSemResposta(true));
    return () => {
      cancelado = true;
    };
  }, []);

  // recusa por estar fora da call não reconecta sozinha: a pessoa entra na call e clica aqui
  function tentarDeNovo() {
    setForaDaCall(null);
    socket.connect();
  }

  let conteudo;
  if (usuario === undefined) {
    conteudo = semResposta ? (
      <div className="vazio">
        <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
        <p>Não consegui falar com o bot</p>
        <p className="aviso">Ele pode estar fora do ar.</p>
        <button type="button" className="botao-texto" onClick={() => window.location.reload()}>
          Tentar de novo
        </button>
      </div>
    ) : (
      <p className="aviso">Carregando...</p>
    );
  } else if (usuario === null) {
    conteudo = (
      <div className="vazio">
        <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
        <p>Entre com o Discord para usar o painel</p>
        <p className="aviso">Você precisa estar na call em que o bot está tocando.</p>
        {/* um link comum: quem faz o login é o servidor (/auth/login manda pro Discord) */}
        <a className="botao-discord" href="/auth/login">
          Entrar com Discord
        </a>
      </div>
    );
  } else if (foraDaCall) {
    conteudo = (
      <div className="vazio">
        <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
        <p>{foraDaCall}</p>
        <p className="aviso">Entre no canal de voz do bot (ou chame ele com /tocar) e tente de novo.</p>
        <button type="button" className="botao-texto" onClick={tentarDeNovo}>
          Tentar de novo
        </button>
      </div>
    );
  } else if (!conectado) {
    conteudo = <p className="aviso">Conectando ao bot...</p>;
  } else if (fila === null) {
    // conectado, mas o primeiro estado ainda não chegou
    conteudo = <p className="aviso">Carregando a fila...</p>;
  } else if (!fila.naCall) {
    conteudo = (
      <div className="vazio">
        <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
        <p>O bot não está em nenhuma call</p>
        <p className="aviso">Use /tocar no Discord para chamá-lo</p>
      </div>
    );
  } else if (!fila.atual && fila.proximas.length === 0) {
    // na call, esperando os 10 minutos antes de sair: dá pra buscar e adicionar
    conteudo = (
      <div className="vazio">
        <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
        <p>Nada tocando agora</p>
        <p className="aviso">Busque uma música acima para começar</p>
      </div>
    );
  } else {
    conteudo = (
      <Fila
        estado={fila}
        tema={tema}
        acoes={{
          aoRemover, aoPular, aoMover, aoPausar, aoContinuar, aoPosicionar, aoEmbaralhar, aoRepetir,
        }}
      />
    );
  }

  return (
    <>
      {/* tema especial: a faixa no topo e os emojis no fundo, fora do <main> pra não mexer
          nas colunas do painel */}
      {temaVisivel && <FundoDoTema imagem={temaVisivel.fundo} />}
      {temaVisivel && <FaixaDoTema texto={temaVisivel.textos?.faixa} />}
      {temaVisivel && !fila?.pausado && <ChuvaDeEmojis emojis={temaVisivel.emojis} />}
      <main className="painel">
        <header className="topo">
          <div className="marca">
            {/* a foto do bot no Discord. Se não carregar (ex.: o bot ainda está ligando), some
                em vez de mostrar o ícone de imagem quebrada */}
            <img
              className="avatar"
              src="/icone.png"
              alt=""
              onError={(evento) => {
                evento.currentTarget.hidden = true;
              }}
            />
            {/* com um tema especial, o nome pode trocar (ex.: "BOLOLÔ") */}
            {/* key: quando o nome muda, o h1 nasce de novo e entra com o 'surgir' (temas.css) */}
            <h1 key={tema?.textos?.titulo ?? 'XIXICA'}>{tema?.textos?.titulo ?? 'XIXICA'}</h1>
          </div>
          {usuario && (
            <div className="conta">
              <span>{usuario.nome}</span>
              {/* logout: o servidor apaga a sessão e o cookie, e volta pra cá */}
              <a href="/auth/sair">Sair</a>
            </div>
          )}
        </header>
        {/* erro: "alert" (o leitor de tela interrompe); sucesso e aviso: "status" (discreto) */}
        {mensagem && (
          <p
            className={`mensagem mensagem-${mensagem.tipo}`}
            role={mensagem.tipo === 'erro' ? 'alert' : 'status'}
          >
            {mensagem.texto}
          </p>
        )}
        {/* só com a fila carregada: ao reconectar o socket é novo e os resultados guardados
            no servidor se perdem, então faz sentido a lista da busca sumir junto */}
        {conectado && fila !== null && (
          <Busca pedir={pedir} naCall={fila.naCall} aoSucesso={mostrarSucesso} />
        )}
        {conteudo}
      </main>
    </>
  );
}
