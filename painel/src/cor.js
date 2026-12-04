import { useEffect, useState } from 'react';

// A cor do painel: claro (o papel) ou escuro (à luz de vela).
// Sem escolha, segue o sistema (o claro/escuro do Windows, do celular ou do navegador). Cada
// pessoa pode trocar no botão do topo, e o navegador dela lembra (localStorage).
// Quem aplica é o atributo data-cor="claro" | "escuro" no <html>: o CSS das cores escuras
// (index.css, App.css, temas.css) vale com data-cor="escuro".
// O index.html já marca a cor antes de o painel carregar (senão a página piscaria na cor
// errada): a mesma conta daqui, repetida lá num script pequeno.

const CHAVE = 'xixica-cor';
const SISTEMA_ESCURO = '(prefers-color-scheme: dark)';

const corDoSistema = () => (window.matchMedia(SISTEMA_ESCURO).matches ? 'escuro' : 'claro');

// a escolha guardada, ou null (segue o sistema). O localStorage pode não existir (aba anônima
// com cookies bloqueados): aí a escolha vale só enquanto a página estiver aberta.
let escolha = (() => {
  try {
    const guardada = localStorage.getItem(CHAVE);
    return guardada === 'claro' || guardada === 'escuro' ? guardada : null;
  } catch {
    return null;
  }
})();

const corAtual = () => escolha ?? corDoSistema();
const aplicar = () => {
  document.documentElement.dataset.cor = corAtual();
};

// Troca pra outra cor. Se a cor nova é a do sistema, esquece a escolha: a pessoa volta a
// seguir o sistema (e um dia que o sistema mudar, o painel muda junto).
function trocar() {
  const nova = corAtual() === 'escuro' ? 'claro' : 'escuro';
  escolha = nova === corDoSistema() ? null : nova;
  try {
    if (escolha) localStorage.setItem(CHAVE, escolha);
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem localStorage: vale até fechar a página */
  }
  aplicar();
}

// Pro botão do topo: [cor atual, trocar]. Também acompanha o sistema mudando com o painel
// aberto (ex.: o celular escurece à noite), pra quem não escolheu nada.
export function useCor() {
  const [cor, setCor] = useState(corAtual);
  useEffect(() => {
    aplicar();
    const media = window.matchMedia(SISTEMA_ESCURO);
    const aoMudarOSistema = () => {
      aplicar();
      setCor(corAtual());
    };
    media.addEventListener('change', aoMudarOSistema);
    return () => media.removeEventListener('change', aoMudarOSistema);
  }, []);
  return [
    cor,
    () => {
      trocar();
      setCor(corAtual());
    },
  ];
}
