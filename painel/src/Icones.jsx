// Ícones em SVG (traço no estilo "outline"), sem depender de biblioteca.
// stroke="currentColor": o ícone pega a cor do texto do botão, então funciona no claro e no escuro.
// aria-hidden: o leitor de tela ignora o desenho; quem descreve a ação é o aria-label do botão.

function Icone({ tamanho = 20, className, children }) {
  return (
    <svg
      className={className}
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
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

export function IconeMusica(props) {
  return (
    <Icone {...props}>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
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
