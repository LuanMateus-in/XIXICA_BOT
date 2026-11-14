import { useMemo } from 'react';

// As peças de um tema especial que aparecem na tela (ver temas.js). O visual de cada estilo
// está no temas.css; quem liga e desliga o tema na página é o useAplicarTema (temas.js).

// A imagem de fundo do tema (pasta temas/ do servidor), numa camada parada atrás de tudo.
// Numa camada própria (e não no fundo da página) pra poder aparecer e sumir com fade e
// "respirar" devagar enquanto a música toca (temas.css). É enfeite: o leitor de tela ignora.
export function FundoDoTema({ imagem }) {
  if (!imagem) return null;
  return (
    <div className="fundo-tema" aria-hidden="true">
      <div
        className="fundo-tema-imagem"
        style={{ backgroundImage: `url("/temas/${encodeURIComponent(imagem)}")` }}
      />
    </div>
  );
}

// A faixa que rola no topo, como letreiro de TV. texto: uma frase ou uma lista delas (passam
// uma depois da outra). O texto se repete pra faixa nunca ficar com buraco; a animação anda
// exatamente uma cópia e recomeça, então a emenda não aparece. É enfeite: o leitor de tela ignora.
export function FaixaDoTema({ texto }) {
  const frases = (Array.isArray(texto) ? texto : [texto]).filter(Boolean);
  if (!frases.length) return null;
  // repete a lista até ter umas 6 frases, pra cobrir telas largas
  const vezes = Math.ceil(6 / frases.length);
  const pedaco = Array.from({ length: vezes }, () => frases.join('   ·   ')).join('   ·   ');
  return (
    <div className="faixa-tema" aria-hidden="true">
      <div className="faixa-tema-trilho">
        <span>{pedaco}   ·   </span>
        <span>{pedaco}   ·   </span>
      </div>
    </div>
  );
}

// "Sorteio" fixo: espalha os números de 0 a 1 de um jeito que parece aleatório (a parte
// quebrada de múltiplos da razão áurea), mas dá sempre o mesmo resultado pra mesma posição.
// Assim os emojis não mudam de lugar a cada vez que a tela é redesenhada.
const espalhar = (i, semente) => ((i + 1) * 0.6180339887 * semente) % 1;

// Emojis caindo no fundo da página: atrás de tudo e sem pegar clique, cada um com o seu
// lugar, tamanho, atraso e velocidade.
export function ChuvaDeEmojis({ emojis }) {
  const gotas = useMemo(() => {
    if (!emojis?.length) return [];
    return Array.from({ length: 14 }, (_, i) => ({
      emoji: emojis[i % emojis.length],
      esquerda: espalhar(i, 1) * 100,
      tamanho: 18 + espalhar(i, 7) * 18,
      atraso: -espalhar(i, 13) * 12, // negativo: já começa no meio da queda, sem esperar
      duracao: 7 + espalhar(i, 29) * 6,
    }));
  }, [emojis]);

  if (!gotas.length) return null;
  return (
    <div className="chuva-tema" aria-hidden="true">
      {gotas.map((g, i) => (
        <span
          key={i}
          style={{
            left: `${g.esquerda}%`,
            fontSize: `${g.tamanho}px`,
            animationDelay: `${g.atraso}s`,
            animationDuration: `${g.duracao}s`,
          }}
        >
          {g.emoji}
        </span>
      ))}
    </div>
  );
}
