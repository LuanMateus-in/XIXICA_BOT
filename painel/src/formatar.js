// Cópia do formatarDuracao do bot (src/index.js): o painel é outro programa e não importa de lá.
// 3723000 -> "62:03" (mm:ss)
export function formatarDuracao(ms) {
  const totalSegundos = Math.floor(ms / 1000);
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
}

// duração de uma música vinda do bot: numa live a duração não faz sentido
export function exibirDuracao(musica) {
  return musica.aoVivo ? 'AO VIVO' : formatarDuracao(musica.duracao);
}

// Cópia do formatarTempo do bot (src/comandos.js), pra somas de tempo onde os segundos não
// importam: 5400000 -> "1h30"; 480000 -> "8 min"
export function formatarTempo(ms) {
  return partesDoTempo(ms).join(' ').trim();
}

// o mesmo, separado em número e unidade (a retrospectiva mostra o número grande):
// 480000 -> ['8', 'min']; 5400000 -> ['1h30', '']
export function partesDoTempo(ms) {
  const minutos = Math.round(ms / 60000);
  return minutos < 60 ? [String(minutos), 'min'] : [`${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`, ''];
}

// há quanto tempo: "agora", "há 5 min", "há 2 h", "há 3 dias"
export function haQuanto(quando, agora = Date.now()) {
  const minutos = Math.floor((agora - quando) / 60000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}
