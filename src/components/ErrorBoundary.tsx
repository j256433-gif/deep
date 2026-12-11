import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado na interface.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F4EC] dark:bg-[#0E091B] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-8">
            <h2 className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC] mb-2">
              Algo precisou ser recarregado
            </h2>
            <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] leading-relaxed mb-6">
              Detectamos um problema ao sincronizar seus dados. Recarregue para continuar.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-sm font-bold hover:bg-[#2EE8C2] transition-colors cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
