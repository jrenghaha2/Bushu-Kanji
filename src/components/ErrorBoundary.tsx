import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan yang tidak terduga.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="studio-canvas flex min-h-screen items-center justify-center px-4 text-[#111A17] dark:text-[#EFF4F2]">
          <div className="w-full max-w-md rounded-3xl border border-[#DCE4E0] bg-white p-6 text-center shadow-lg dark:border-[#24332E] dark:bg-[#141C1A]">
            <h1 className="font-[var(--font-display)] text-xl font-bold">
              Terjadi Kendala Aplikasi
            </h1>
            <p className="mt-2 text-sm text-[#4C5F59] dark:text-[#98ABA5]">
              Muat ulang halaman untuk memulihkan tampilan. Progres lokalmu tetap aman di perangkat.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Muat ulang halaman</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
