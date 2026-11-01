import { useEffect, useRef, useState } from 'react';
import { socket } from './socket.js';
import Busca from './Busca.jsx';
import Fila from './Fila.jsx';
import { IconeMusica } from './Icones.jsx';
import './App.css';

// http://localhost:5173/?guild=123 -> '123' (null se não tiver)
// É assim que o link mandado pelo bot vai chegar na Etapa 7 (com um token ao lado)
const guildId = new URLSearchParams(window.location.search).get('guild');

export default function App() {
  const [fila, setFila] = useState(null);       // null = ainda não recebi nada
  const [conectado, setConectado] = useState(false);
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

  // posicao começa em 0; o id é da música que a pessoa está VENDO nessa posição
  // (o servidor confere, pra não remover a música errada se a fila mudou)
  const aoRemover = (posicao, id) => pedir('remover', { posicao, id });
  const aoPular = (id) => pedir('pular', { id });

  // ao sair da página, cancela o timer pendente do erro
  useEffect(() => () => clearTimeout(timerErro.current), []);

  useEffect(() => {
    if (!guildId) return;

    // Roda a CADA conexão, inclusive nas reconexões: quando a conexão cai
    // (ex.: o bot reiniciou) o servidor esquece a sala, então é preciso entrar de novo.
    function aoConectar() {
      setConectado(true);
      socket.emit('entrar', guildId);
    }
    function aoDesconectar() {
      setConectado(false);
      // esquece a fila velha: ao reconectar mostra "Carregando a fila..." até a nova chegar,
      // em vez de piscar a fila de antes da queda
      setFila(null);
    }
    function aoReceberFila(estado) {
      setFila(estado);
    }

    socket.on('connect', aoConectar);
    socket.on('disconnect', aoDesconectar);
    socket.on('fila', aoReceberFila);

    // se o socket conectou antes deste efeito rodar, o 'connect' já passou e não vem de novo
    if (socket.connected) aoConectar();

    // limpeza: sem ela, o StrictMode (que roda o efeito 2x em desenvolvimento)
    // deixaria ouvintes em dobro e tudo chegaria duas vezes
    return () => {
      socket.off('connect', aoConectar);
      socket.off('disconnect', aoDesconectar);
      socket.off('fila', aoReceberFila);
    };
  }, []);

  let conteudo;
  if (!guildId) {
    conteudo = (
      <p className="aviso">
        Falta o servidor no link. Use o formato <code>?guild=ID_DO_SERVIDOR</code>
      </p>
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
        <p className="aviso">Use /tocar no Discord para chamá-lo</p>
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
      <Fila atual={fila.atual} proximas={fila.proximas} aoRemover={aoRemover} aoPular={aoPular} />
    );
  }

  return (
    <main className="painel">
      <h1>XIXICA</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {/* só com a fila carregada: ao reconectar o socket é novo e os resultados guardados
          no servidor se perdem, então faz sentido a lista da busca sumir junto */}
      {guildId && conectado && fila !== null && <Busca pedir={pedir} naCall={fila.naCall} />}
      {conteudo}
    </main>
  );
}
