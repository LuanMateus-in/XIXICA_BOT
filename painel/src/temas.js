// Temas especiais (o "easter egg"): quando uma música específica toca, o painel de todo mundo
// muda de cara, e volta ao normal quando ela acaba, é pulada ou removida. É só visual: o bot,
// a fila e os botões continuam iguais.
//
// Um tema é:
//   nome      -> pra você saber qual é (não aparece na tela)
//   gatilho   -> quando ligar: { ids: [ids de vídeo do YouTube], palavras: [palavras no título] }
//                (as palavras ignoram maiúscula e acento: "bololo" pega "Bololô")
//   estilo    -> o visual, que mora no temas.css (por enquanto: "zoeira")
//   textos    -> todos opcionais:
//                titulo       -> no lugar do "XIXICA" no topo
//                tocandoAgora -> no lugar do "Tocando agora"
//                faixa        -> a faixa que rola no topo: uma frase ou uma lista de frases
//                aba          -> o título da aba do navegador
//   emojis    -> os que caem no fundo (opcional; sem eles, não chove nada)
//   cores     -> opcional: troca cores do estilo, ex. { "--accent": "#ff2e93" } (ver index.css)
//   fundo     -> opcional: uma imagem de fundo, que fica na pasta temas/ (ex.: "bololo.jpg").
//                Só nos temas do temas.json: a imagem é sua e não vai pro git.
//
// Os temas deste arquivo vêm com o projeto. As piadas internas de vocês ficam no temas.json da
// raiz do projeto (fora do git, ver temas.example.json): o bot manda elas pro painel só depois
// do login, e elas têm prioridade sobre as daqui.
import { useEffect, useState } from 'react';

export const TEMAS_DO_PROJETO = [
  {
    nome: 'Modo Bololô',
    // "Shake It Bololô ft. Classics of MPB", do canal AOM, e qualquer outra versão com "bololo" no título
    gatilho: { ids: ['oowBXzfcl90'], palavras: ['bololo'] },
    estilo: 'zoeira',
    textos: {
      titulo: 'BOLOLÔ',
      tocandoAgora: '🔊 TÁ TOCANDO O BOLOLÔ',
      faixa: 'SHAKE IT BOLOLÔ 🔊🔥💚💛',
      aba: '🔊 BOLOLÔ · XIXICA',
    },
    emojis: ['😂', '🔥', '💃', '💚', '💛', '🔊', '🕺'],
  },
];

const TITULO_NORMAL = document.title;
// quanto tempo o tema fica na tela depois que a música especial sai: o tempo do fade de saída
// (o temas.css usa o mesmo tempo)
const DURACAO_SAIDA = 600;

// A saída suave: quando a música especial sai, o tema continua "visível" por DURACAO_SAIDA,
// com saindo = true (a imagem, a faixa e os emojis somem com um fade), e só então desliga.
// Se outra música especial entra nesse meio-tempo, ela assume na hora.
// Quem pediu ao sistema menos animação: sai na hora, sem esperar.
export function useTemaComSaida(tema) {
  // o último tema que esteve ligado. Atualizar o estado durante o desenho, como aqui, é o
  // jeito que o React recomenda pra "lembrar o valor anterior" de uma prop
  const [ultimo, setUltimo] = useState(null);
  if (tema && tema !== ultimo) setUltimo(tema);
  const saindo = !tema && ultimo !== null;

  useEffect(() => {
    if (!saindo) return undefined;
    const semAnimacao = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setUltimo(null), semAnimacao ? 0 : DURACAO_SAIDA);
    return () => clearTimeout(timer);
  }, [saindo]);

  return { temaVisivel: tema ?? ultimo, saindo };
}

// Liga o tema na página inteira: <html data-tema="zoeira" data-tema-tocando="sim">, as cores
// trocadas e o título da aba. Sem tema (ou quando a música especial sai), desfaz tudo.
// tocando: com a música pausada, o que sacode para (o CSS olha o data-tema-tocando).
// saindo: o tema está no fade de saída (o CSS olha o data-tema-saindo).
export function useAplicarTema(tema, tocando, saindo = false) {
  useEffect(() => {
    const raiz = document.documentElement;
    if (!tema) return undefined;

    raiz.dataset.tema = tema.estilo ?? '';
    const cores = Object.entries(tema.cores ?? {});
    for (const [nome, valor] of cores) raiz.style.setProperty(nome, valor);
    if (tema.textos?.aba) document.title = tema.textos.aba;
    // com imagem de fundo (o FundoDoTema), os blocos de texto ganham papel translúcido (temas.css)
    if (tema.fundo) raiz.dataset.temaFundo = '';

    return () => {
      delete raiz.dataset.tema;
      delete raiz.dataset.temaFundo;
      for (const [nome] of cores) raiz.style.removeProperty(nome);
      document.title = TITULO_NORMAL;
    };
  }, [tema]);

  useEffect(() => {
    const raiz = document.documentElement;
    if (!tema) return undefined;
    raiz.dataset.temaTocando = tocando ? 'sim' : 'nao';
    if (saindo) raiz.dataset.temaSaindo = '';
    return () => {
      delete raiz.dataset.temaTocando;
      delete raiz.dataset.temaSaindo;
    };
  }, [tema, tocando, saindo]);
}

// "Bololô!" -> "bololo!": sem acento e em minúsculas, pra comparar títulos
function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// O tema da música que está tocando, ou null. O primeiro da lista que bater ganha.
export function acharTema(atual, temas) {
  if (!atual) return null;
  const titulo = normalizar(atual.titulo);
  return (
    temas.find(({ gatilho = {} }) => {
      const porId = Array.isArray(gatilho.ids) && gatilho.ids.includes(atual.id);
      const porPalavra =
        Array.isArray(gatilho.palavras) &&
        gatilho.palavras.some((palavra) => normalizar(palavra) && titulo.includes(normalizar(palavra)));
      return porId || porPalavra;
    }) ?? null
  );
}
