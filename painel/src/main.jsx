import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// As letras vêm junto com o painel (sem depender do Google Fonts), só o alfabeto latino,
// que já tem os acentos do português:
//   IM Fell English      -> títulos: tipos de gravura antiga, o mundo da foto da XIXICA
//   IM Fell English SC   -> rótulos em versalete ("TOCANDO AGORA", "A SEGUIR")
//   Crimson Pro          -> o texto: serifada de livro, boa de ler em tamanho pequeno
//   IBM Plex Mono        -> os tempos (02:28): números da mesma largura, não "pulam"
import '@fontsource/im-fell-english/latin-400.css'
import '@fontsource/im-fell-english/latin-400-italic.css'
import '@fontsource/im-fell-english-sc/latin-400.css'
import '@fontsource/crimson-pro/latin-400.css'
import '@fontsource/crimson-pro/latin-400-italic.css'
import '@fontsource/crimson-pro/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './index.css'
import App from './App.jsx'
import ErroDoPainel from './ErroDoPainel.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErroDoPainel>
      <App />
    </ErroDoPainel>
  </StrictMode>,
)
// o painel chegou a carregar: o aviso de "o painel não carregou" do index.html não aparece
window.__painelMontado = true
