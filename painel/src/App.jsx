import { useEffect, useState } from 'react';
import { socket } from './socket.js';
import Fila from './Fila.jsx';
import './App.css';

// http://localhost:5173/?guild=123 -> '123' (null se não tiver)
// É assim que o link mandado pelo bot vai chegar na Etapa 7 (com um token ao lado)
const guildId = new URLSearchParams(window.location.search).get('guild');

export default function App() {
  const [fila, setFila] = useState(null);       // null = ainda não recebi nada
  const [conectado, setConectado] = useState(false);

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
  } else if (!fila.atual && fila.proximas.length === 0) {
    conteudo = <p className="aviso">O bot não está tocando nada</p>;
  } else {
    conteudo = <Fila atual={fila.atual} proximas={fila.proximas} />;
  }

  return (
    <main className="painel">
      <h1>XIXICA</h1>
      {conteudo}
    </main>
  );
}
