import { Component } from 'react';
import { IconeAbelha } from './Icones.jsx';

// Se alguma parte do painel quebrar enquanto desenha a tela, o React apaga tudo e a página
// fica vazia. Este componente "segura" o erro (é o jeito do React: um error boundary, que
// precisa ser uma classe) e mostra o que aconteceu, com um botão de recarregar.
export default class ErroDoPainel extends Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    console.error('O painel quebrou:', erro, info.componentStack);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <main className="painel">
        <div className="vazio">
          <IconeAbelha tamanho={48} espessura={1.2} className="ornamento" />
          <p>O painel encontrou um erro</p>
          <p className="aviso">Recarregue a página. Se continuar, mande um print desta tela pra quem hospeda o XIXICA.</p>
          <pre className="erro-do-painel">{String(this.state.erro?.message ?? this.state.erro)}</pre>
          <button type="button" className="botao-texto" onClick={() => window.location.reload()}>
            Recarregar
          </button>
        </div>
      </main>
    );
  }
}
