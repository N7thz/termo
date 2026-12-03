import { RotateCw, TriangleAlert } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { actionButton } from './ui'

interface State {
  error: Error | null
}

/**
 * Erro ao desenhar a interface: em vez da janela em branco, uma tela curta com o erro e "Recarregar".
 * Os terminais abertos fecham ao recarregar, mas a sessão salva (abas e pastas) volta.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[termo] erro na interface', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div
        role="alert"
        className="flex h-screen flex-col items-center justify-center gap-3 bg-bg px-4 text-center text-text"
      >
        <TriangleAlert size={22} className="text-muted" aria-hidden="true" />
        <h1 className="m-0 text-[15px] font-normal">Algo deu errado nesta tela</h1>
        <p className="m-0 max-w-[520px] font-mono text-[12px] break-words text-muted select-text">
          {error.message || String(error)}
        </p>
        <button
          type="button"
          className={`${actionButton} mt-1 border border-border text-text`}
          onClick={() => window.location.reload()}
        >
          <RotateCw size={14} aria-hidden="true" />
          Recarregar
        </button>
      </div>
    )
  }
}
