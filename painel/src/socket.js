import { io } from 'socket.io-client';

// http://localhost:3000/?token=abc -> 'abc' (null se o link não tiver token)
// O token é o "ingresso" que o /painel manda no Discord: diz ao servidor quem você é e em qual
// servidor do Discord está. Por isso o painel não manda mais guildId nenhum.
export const token = new URLSearchParams(window.location.search).get('token');

// UMA conexão para a página inteira. Um módulo só roda uma vez,
// então todo componente que importar daqui usa este mesmo socket.
// io() sem endereço: conecta no mesmo endereço da página (o Express serve as duas coisas;
// em desenvolvimento, o Vite repassa pro bot).
// auth: o token vai no "aperto de mão" da conexão, e o servidor valida antes de aceitar.
// autoConnect: false -> só conecta se tiver token (sem token, nem tenta).
// O Socket.IO reconecta sozinho se o bot reiniciar (e o servidor valida o token de novo).
export const socket = io({ auth: { token }, autoConnect: false });

if (token) socket.connect();
