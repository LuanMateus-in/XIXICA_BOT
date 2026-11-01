import { io } from 'socket.io-client';

// UMA conexão para a página inteira. Um módulo só roda uma vez,
// então todo componente que importar daqui usa este mesmo socket.
// O Socket.IO reconecta sozinho se o bot reiniciar.
// TODO (Etapa 7): endereço fixo só funciona neste PC (no PC de um amigo, "localhost" é o PC dele).
//   Quando o Express servir o build do React, trocar por io() sem endereço (usa o mesmo do site).
export const socket = io('http://localhost:3000');
