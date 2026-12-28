import React, { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('OA AI ErrorBoundary caught error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f4f5f9] dark:bg-[#090b10] px-6 py-12">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] p-8 text-center">
            <h1 className="font-display text-xl font-bold text-[#11141c] dark:text-white">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8] break-words">
              {this.state.message.startsWith('{')
                ? 'A network or server error occurred. Please try again or reload the page.'
                : this.state.message}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="rounded-xl border border-slate-300 dark:border-white/[0.12] px-4 py-2.5 text-sm font-semibold text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                Reload OA AI
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
