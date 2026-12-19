import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown) {
    // Keep details in console for debugging without exposing to users.
    console.error('Yarmak error boundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh items-center justify-center bg-warm px-6 text-center"
        >
          <div className="max-w-sm">
            <p className="text-[17px] font-bold text-forest">یارمک</p>
            <p className="mt-2 text-[15px] leading-7 text-ink/80">
              در حال بارگذاری یارمک...
            </p>
            <p className="mt-3 text-[14px] leading-6 text-muted">
              اگر صفحه باز نشد، مرورگر را ببندید و دوباره باز کنید.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}