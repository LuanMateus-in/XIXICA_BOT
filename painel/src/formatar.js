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
