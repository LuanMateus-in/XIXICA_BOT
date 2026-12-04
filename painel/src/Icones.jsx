// Ícones em SVG (traço no estilo "outline"), sem depender de biblioteca.
// stroke="currentColor": o ícone pega a cor do texto do botão, então funciona no claro e no escuro.
// aria-hidden: o leitor de tela ignora o desenho; quem descreve a ação é o aria-label do botão.

// espessura: a grossura do traço. Desenho grande (a abelha das telas vazias) fica melhor fino.
function Icone({ tamanho = 20, espessura = 2, className, children }) {
  return (
    <svg
      className={className}
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={espessura}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function IconeBuscar(props) {
  return (
    <Icone {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </Icone>
  );
}

export function IconeAdicionar(props) {
  return (
    <Icone {...props}>
      <path d="M12 5v14M5 12h14" />
    </Icone>
  );
}

export function IconePular(props) {
  return (
    <Icone {...props}>
      <path d="M5 4.5v15l11-7.5z" fill="currentColor" />
      <path d="M19 5v14" />
    </Icone>
  );
}

export function IconePausar(props) {
  return (
    <Icone {...props}>
      <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
    </Icone>
  );
}

export function IconeTocar(props) {
  return (
    <Icone {...props}>
      <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
    </Icone>
  );
}

export function IconeEmbaralhar(props) {
  return (
    <Icone {...props}>
      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </Icone>
  );
}

// repetir: duas setas em círculo; com uma=true, um "1" no meio (repetir só a música atual)
export function IconeRepetir({ uma = false, ...props }) {
  return (
    <Icone {...props}>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
      {uma && <path d="M11 10h1v4" />}
    </Icone>
  );
}

export function IconeRemover(props) {
  return (
    <Icone {...props}>
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />
    </Icone>
  );
}

// alça de arrastar (⠿): seis pontinhos
export function IconeArrastar(props) {
  return (
    <Icone {...props}>
      <circle cx="9" cy="6" r="1" fill="currentColor" />
      <circle cx="15" cy="6" r="1" fill="currentColor" />
      <circle cx="9" cy="12" r="1" fill="currentColor" />
      <circle cx="15" cy="12" r="1" fill="currentColor" />
      <circle cx="9" cy="18" r="1" fill="currentColor" />
      <circle cx="15" cy="18" r="1" fill="currentColor" />
    </Icone>
  );
}

// A abelha da XIXICA, de frente: asas, cabeça com antenas e o corpo listrado.
// (O mesmo desenho vira o marcador da barra de progresso, no App.css, e o ícone padrão do
// atalho, no scripts/xixica.ico: se mudar aqui, vale mudar lá também.)
export function IconeAbelha(props) {
  return (
    <Icone {...props}>
      <ellipse cx="7.2" cy="9" rx="3.9" ry="2.3" transform="rotate(-28 7.2 9)" />
      <ellipse cx="16.8" cy="9" rx="3.9" ry="2.3" transform="rotate(28 16.8 9)" />
      <circle cx="12" cy="7.2" r="1.9" />
      <path d="M11.2 5.5c-.4-1.3-1.2-2.2-2.3-2.4M12.8 5.5c.4-1.3 1.2-2.2 2.3-2.4" />
      <path d="M12 9.6c2.3 0 3.8 2.1 3.8 4.7 0 3-1.8 5.4-3.8 6.4-2-1-3.8-3.4-3.8-6.4 0-2.6 1.5-4.7 3.8-4.7z" />
      <path d="M8.5 12.8h7M8.3 15.4h7.4M9 18h6" />
    </Icone>
  );
}

// Um favo de mel (hexágono em pé): o fundo do botão de tocar e dos "+" da busca.
// Duas peças, pintadas pelo CSS: o anel (só o contorno) e o miolo (o recheio).
export function Favo({ className = 'favo' }) {
  return (
    <svg className={className} viewBox="0 0 60 60" aria-hidden="true">
      <polygon className="favo-anel" points="30,2 54.2,16 54.2,44 30,58 5.8,44 5.8,16" />
      <polygon className="favo-miolo" points="30,7.5 49.4,18.75 49.4,41.25 30,52.5 10.6,41.25 10.6,18.75" />
    </svg>
  );
}

// rádio antiga: a caixa, o alto-falante e a antena (o modo rádio e as músicas que ele escolhe)
export function IconeRadio(props) {
  return (
    <Icone {...props}>
      <rect x="3" y="9" width="18" height="12" rx="2" />
      <path d="m7 9 10-5" />
      <circle cx="9" cy="15" r="2.5" />
      <path d="M15 13.5h2.5M15 16.5h2.5" />
    </Icone>
  );
}

// sol (passar pro claro) e lua (passar pro escuro): o botão da cor do painel
export function IconeSol(props) {
  return (
    <Icone {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Icone>
  );
}

export function IconeLua(props) {
  return (
    <Icone {...props}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </Icone>
  );
}

// um relógio voltando no tempo (a retrospectiva)
export function IconeRetrospectiva(props) {
  return (
    <Icone {...props}>
      <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </Icone>
  );
}

// tocar de novo: uma seta voltando, com o "play" dentro
export function IconeTocarDeNovo(props) {
  return (
    <Icone {...props}>
      <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
      <path d="M3 3v5h5" />
      <path d="M10 9v6l5-3z" fill="currentColor" />
    </Icone>
  );
}

export function IconeFechar(props) {
  return (
    <Icone {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icone>
  );
}

export function IconeCarregando(props) {
  return (
    <Icone {...props}>
      <path d="M21 12a9 9 0 1 1-9-9" />
    </Icone>
  );
}
