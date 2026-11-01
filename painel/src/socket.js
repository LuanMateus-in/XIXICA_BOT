import { io } from 'socket.io-client';

// UMA conexão para a página inteira. Um módulo só roda uma vez,
// então todo componente que importar daqui usa este mesmo socket.
// io() sem endereço: conecta no mesmo endereço da página (o Express serve as duas coisas;
// em desenvolvimento, o Vite repassa pro bot).
// Sem token aqui: quem diz quem você é é o cookie do login, que o navegador manda sozinho
// (o JavaScript da página nem consegue ler, é httpOnly).
// autoConnect: false -> o App só conecta depois de confirmar que a pessoa está logada.
// O Socket.IO reconecta sozinho se o bot reiniciar (e o servidor confere tudo de novo).
export const socket = io({ autoConnect: false });
