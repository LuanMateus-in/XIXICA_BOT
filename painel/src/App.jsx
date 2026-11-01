import { useEffect, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { socket, token } from './socket.js';
import Busca from './Busca.jsx';
import Fila from './Fila.jsx';
import { IconeMusica } from './Icones.jsx';
import './App.css';

export default function App() {
  const [fila, setFila] = useState(null);       // null = ainda não recebi nada
  const [conectado, setConectado] = useState(false);
  // mensagem quando o servidor recusa o link (token inválido ou expirado); null = tudo certo
  const [linkInvalido, setLinkInvalido] = useState(null);
  const [erro, setErro] = useState(null);       // mensagem de erro de uma ação (some sozinha)
  const timerErro = useRef(null);               // useRef: guarda o timer sem redesenhar a tela

  // mostra o erro por 4 segundos; um erro novo reinicia a contagem
  function mostrarErro(mensagem) {
    clearTimeout(timerErro.current);
    setErro(mensagem);
    timerErro.current = setTimeout(() => setErro(null), 4000);
  }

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
      if (atual) setFila(atual.estado);
      // se até isso falhar, o próximo 'fila' do servidor corrige a tela
    }
  }

  // ao sair da página, cancela o timer pendente do erro
  useEffect(() => () => clearTimeout(timerErro.current), []);

  useEffect(() => {
    if (!token) return;

    // Roda a CADA conexão, inclusive nas reconexões. Não precisa mais pedir pra entrar
    // na sala: o servidor valida o token, coloca o socket na sala e manda a fila sozinho.
    function aoConectar() {
      setConectado(true);
      setLinkInvalido(null);
    }
    function aoDesconectar() {
      setConectado(false);
      // esquece a fila velha: ao reconectar mostra "Carregando a fila..." até a nova chegar,
      // em vez de piscar a fila de antes da queda
      setFila(null);
    }
    // A conexão foi recusada ou não chegou no bot. Dois casos bem diferentes:
    // - o servidor recusou o token (o middleware manda data.sessao): o link não vale mais,
    //   e o Socket.IO NÃO tenta de novo. A pessoa precisa de um link novo.
    // - o bot está fora do ar (erro de rede, sem data): o Socket.IO continua tentando
    //   sozinho, e a tela segue em "Conectando ao bot...".
    function aoFalharConexao(erro) {
      if (erro.data?.sessao === 'invalida') setLinkInvalido(erro.message);
    }
    function aoReceberFila(estado) {
      setFila(estado);
    }

    socket.on('connect', aoConectar);
    socket.on('disconnect', aoDesconectar);
    socket.on('connect_error', aoFalharConexao);
    socket.on('fila', aoReceberFila);

    // se o socket conectou antes deste efeito rodar, o 'connect' já passou e não vem de novo
    if (socket.connected) aoConectar();

    // limpeza: sem ela, o StrictMode (que roda o efeito 2x em desenvolvimento)
    // deixaria ouvintes em dobro e tudo chegaria duas vezes
    return () => {
      socket.off('connect', aoConectar);
      socket.off('disconnect', aoDesconectar);
      socket.off('connect_error', aoFalharConexao);
      socket.off('fila', aoReceberFila);
    };
  }, []);

  let conteudo;
  if (!token) {
    conteudo = (
      <div className="vazio">
        <IconeMusica tamanho={36} />
        <p>Abra o painel pelo seu link</p>
        <p className="aviso">Use /painel no Discord para receber o link</p>
      </div>
    );
  } else if (linkInvalido) {
    conteudo = (
      <div className="vazio">
        <IconeMusica tamanho={36} />
        <p>{linkInvalido}</p>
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
        <IconeMusica tamanho={36} />
        <p>O bot não está em nenhuma call</p>
        <p className="aviso">Use /painel ou /tocar no Discord para chamá-lo</p>
      </div>
    );
  } else if (!fila.atual && fila.proximas.length === 0) {
    // na call, esperando os 2 minutos antes de sair: dá pra buscar e adicionar
    conteudo = (
      <div className="vazio">
        <IconeMusica tamanho={36} />
        <p>Nada tocando agora</p>
        <p className="aviso">Busque uma música acima para começar</p>
      </div>
    );
  } else {
    conteudo = (
      <Fila
        atual={fila.atual}
        proximas={fila.proximas}
        aoRemover={aoRemover}
        aoPular={aoPular}
        aoMover={aoMover}
      />
    );
  }

  return (
    <main className="painel">
      <h1>XIXICA</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {/* só com a fila carregada: ao reconectar o socket é novo e os resultados guardados
          no servidor se perdem, então faz sentido a lista da busca sumir junto */}
      {conectado && fila !== null && <Busca pedir={pedir} naCall={fila.naCall} />}
      {conteudo}
    </main>
  );
}
