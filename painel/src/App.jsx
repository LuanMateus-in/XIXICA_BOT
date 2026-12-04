import { useEffect, useMemo, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { socket } from './socket.js';
import Busca from './Busca.jsx';
import Fila from './Fila.jsx';
import { useCor } from './cor.js';
import { IconeAbelha, IconeLua, IconeRetrospectiva, IconeSol } from './Icones.jsx';
import Modos from './Modos.jsx';
import Retrospectiva from './Retrospectiva.jsx';
import { ChuvaDeEmojis, FaixaDoTema, FundoDoTema } from './Tema.jsx';
import { TEMAS_DO_PROJETO, acharTema, useAplicarTema, useTemaComSaida } from './temas.js';
import './App.css';
import './temas.css';

// O estado que o bot manda, mais a hora em que chegou: a barra de progresso anda a partir dela
// (o bot só manda a posição quando algo muda, não a cada segundo)
const comHorario = (estado) => ({ ...estado, recebidoEm: Date.now() });

// tem música na tela (tocando ou na fila)?
const temMusica = (estado) => Boolean(estado?.naCall && (estado.atual || estado.proximas.length > 0));

// Quanto dura a "cena de fim": o braço sai do disco e tudo some aos poucos (App.css,
// .encerrando). Só depois disso a tela de "nada tocando" entra.
const DURACAO_DO_FIM = 900;

export default function App() {
  const [fila, setFila] = useState(null);       // null = ainda não recebi nada
  // A última fila com música, enquanto ela sai de cena (a música acabou, ou o bot saiu da call).
  // Sem isto, o disco e a fila sumiriam num corte seco. null = não está encerrando.
  const [encerrando, setEncerrando] = useState(null);
  const ultimaFila = useRef(null);              // a fila que está na tela agora
  const timerEncerrando = useRef(null);
  const [conectado, setConectado] = useState(false);
  // quem está logado: undefined = ainda perguntando ao servidor; null = não logado; { id, nome }
  const [usuario, setUsuario] = useState(undefined);
  // o /auth/eu não respondeu (bot fora do ar): mostra "tentar de novo" em vez do login
  const [semResposta, setSemResposta] = useState(false);
  // a conexão foi recusada porque a pessoa não está na call do bot: a mensagem do servidor, ou null
  const [foraDaCall, setForaDaCall] = useState(null);
  // mensagem que aparece embaixo e some sozinha: { id, texto, tipo, saindo } ou null. Tipos:
  //   'erro'    -> uma ação SUA falhou (vermelho)
  //   'sucesso' -> uma ação sua deu certo e vale confirmar (verde, ex.: "25 músicas adicionadas")
  //   'aviso'   -> um acontecimento do bot pra todo mundo (neutro, ex.: "não consegui tocar X")
  const [mensagem, setMensagem] = useState(null);
  const timerMensagem = useRef(null);           // useRef: guarda o timer sem redesenhar a tela
  // as piadas internas (temas.json do servidor, só depois do login); as do projeto estão no temas.js
  const [temasPrivados, setTemasPrivados] = useState([]);
  const [retrospectivaAberta, setRetrospectivaAberta] = useState(false);
  // claro ou escuro (segue o sistema até a pessoa escolher no botão do topo; ver cor.js)
  const [cor, trocarCor] = useCor();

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

  // Mostra por 4 segundos; uma mensagem nova substitui a anterior e reinicia a contagem.
  // No fim, 'saindo' liga a animação de saída (App.css) e só depois de 300ms ela some de vez.
  // id: cada mensagem é um elemento novo, então a nova entra com a animação mesmo que a
  // anterior ainda esteja na tela.
  function mostrarMensagem(texto, tipo) {
    clearTimeout(timerMensagem.current);
    setMensagem({ id: Date.now(), texto, tipo, saindo: false });
    timerMensagem.current = setTimeout(() => {
      setMensagem((atual) => atual && { ...atual, saindo: true });
      timerMensagem.current = setTimeout(() => setMensagem(null), 300);
    }, 4000);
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
  // Com a votação valendo, o pedido vira um voto: a resposta diz quantos já tem
  async function aoPular(uid) {
    const resposta = await pedir('pular', { uid });
    if (resposta && !resposta.pulou) {
      mostrarMensagem(`Seu voto conta: ${resposta.votos} de ${resposta.necessarios} pra pular`, 'aviso');
    }
  }
  const aoPausar = (uid) => pedir('pausar', { uid });
  const aoContinuar = (uid) => pedir('continuar', { uid });
  // posicao em ms; devolve a Promise do pedir (a barra volta pro lugar se for recusado)
  const aoPosicionar = (uid, posicao) => pedir('posicionar', { uid, posicao });
  const aoRepetir = (modo) => pedir('repetir', { modo });
  async function aoEmbaralhar() {
    if (await pedir('embaralhar')) mostrarSucesso('Fila embaralhada');
  }
  // os modos da call valem pra todo mundo: os outros recebem um aviso de quem mudou (o bot manda)
  async function aoMudarModo(modo, ligado) {
    if (await pedir('modo', { modo, ligado })) mostrarSucesso(ligado ? 'Modo ligado' : 'Modo desligado');
  }

  // Arrastar com atualização otimista: a ordem nova aparece NA HORA pra quem arrastou,
  // sem esperar o servidor (senão o item "pula de volta" por um instante antes de ir pro lugar).
  async function aoMover(de, para, uid) {
    // forma funcional: parte do estado mais recente, mesmo que um 'fila' tenha acabado de chegar
    setFila((anterior) =>
      anterior && { ...anterior, proximas: arrayMove(anterior.proximas, de, para) },
    );

    const resposta = await pedir('mover', { de, para, uid });
    // fila justa: a música foi pro lugar mais perto que é da pessoa que pediu (o 'fila' que
    // chega em seguida mostra onde)
    if (resposta?.ajustada) mostrarMensagem('Na fila justa, a música fica na vez de quem pediu', 'aviso');
    if (!resposta) {
      // O servidor recusou (o pedir já mostrou o erro) e a tela está com uma ordem que não
      // existe. Não dá pra só restaurar uma cópia de antes: se um 'fila' legítimo chegou nesse
      // meio-tempo (ex.: outra música começou), apagaria a verdade com dados velhos.
      // A fonte da verdade é o servidor: a ação 'estado' devolve a fila atual só pra quem pediu.
      const atual = await pedir('estado');
      if (atual) receberEstado(atual.estado);
      // se até isso falhar, o próximo 'fila' do servidor corrige a tela
    }
  }

  // Chegou um estado novo do bot. Se a música acabou de sair da tela (tinha música, agora não
  // tem), a fila de antes fica mais um instante, "encerrando", antes da tela vazia aparecer:
  // a barra completa, o disco para, o braço sobe e tudo some aos poucos.
  // (Quem pediu ao sistema menos animação vai direto pra tela vazia.)
  function receberEstado(estado) {
    const antes = ultimaFila.current;
    clearTimeout(timerEncerrando.current);
    const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (temMusica(antes) && !temMusica(estado) && antes.atual && !menosMovimento) {
      setEncerrando({
        ...antes,
        pausado: true,                  // o disco para e o braço sai de cima dele
        posicao: antes.atual.duracao,   // a barra completa
        votacao: null,
        recebidoEm: Date.now(),
      });
      timerEncerrando.current = setTimeout(() => setEncerrando(null), DURACAO_DO_FIM);
    } else {
      // voltou a ter música (alguém pediu algo durante a cena de fim): a cena acaba na hora
      setEncerrando(null);
    }
    ultimaFila.current = estado;
    setFila(comHorario(estado));
  }

  // ao sair da página, cancela os timers pendentes (do aviso e da cena de fim)
  useEffect(
    () => () => {
      clearTimeout(timerMensagem.current);
      clearTimeout(timerEncerrando.current);
    },
    [],
  );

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
      ultimaFila.current = null;
      setEncerrando(null);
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
      receberEstado(estado);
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
  } else if (encerrando) {
    // a cena de fim: a fila de antes, parada e sumindo (sem botões: ela já não existe)
    conteudo = (
      <Fila
        estado={encerrando}
        tema={tema}
        eu={usuario.id}
        acoes={{}}
        lateral={<Modos modos={encerrando.modos} aoMudar={aoMudarModo} />}
        encerrando
      />
    );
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
      <>
        <div className="vazio">
          <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
          <p>Nada tocando agora</p>
          <p className="aviso">
            {fila.modos?.radio
              ? 'Busque uma música acima: quando ela acabar, a rádio continua a partir dela'
              : 'Busque uma música acima para começar'}
          </p>
        </div>
        <Modos modos={fila.modos} aoMudar={aoMudarModo} />
      </>
    );
  } else {
    conteudo = (
      <Fila
        estado={fila}
        tema={tema}
        eu={usuario.id}
        lateral={<Modos modos={fila.modos} aoMudar={aoMudarModo} />}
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
          {/* sempre aparece (até antes do login): o botão da cor é de quem está olhando */}
          <div className="conta">
            {/* claro ou escuro: mostra o ícone da cor pra onde vai (sol = passar pro claro) */}
            <button
              type="button"
              className="botao-discreto"
              onClick={trocarCor}
              aria-label={cor === 'escuro' ? 'Usar o painel claro' : 'Usar o painel escuro'}
              title={cor === 'escuro' ? 'Painel claro' : 'Painel escuro'}
            >
              {cor === 'escuro' ? <IconeSol tamanho={17} /> : <IconeLua tamanho={17} />}
            </button>
            {usuario && (
              <>
                {/* a retrospectiva só abre com o painel conectado (é o bot que manda os números) */}
                {conectado && fila?.naCall && (
                  <button
                    type="button"
                    className="botao-discreto"
                    onClick={() => setRetrospectivaAberta(true)}
                    aria-label="Retrospectiva"
                    title="Retrospectiva: o que tocou, as mais tocadas e quem mais pediu"
                  >
                    <IconeRetrospectiva tamanho={17} />
                  </button>
                )}
                <span>{usuario.nome}</span>
                {/* logout: o servidor apaga a sessão e o cookie, e volta pra cá */}
                <a href="/auth/sair">Sair</a>
              </>
            )}
          </div>
        </header>
        {/* erro: "alert" (o leitor de tela interrompe); sucesso e aviso: "status" (discreto) */}
        {mensagem && (
          <p
            key={mensagem.id}
            className={`mensagem mensagem-${mensagem.tipo}${mensagem.saindo ? ' saindo' : ''}`}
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
      {/* fora do <main>: a janela fica por cima de tudo, e o fundo escurece inteiro */}
      <Retrospectiva
        aberta={retrospectivaAberta && conectado && Boolean(fila?.naCall)}
        aoFechar={() => setRetrospectivaAberta(false)}
        pedir={pedir}
        aoSucesso={mostrarSucesso}
        atualId={fila?.atual?.uid}
      />
    </>
  );
}
