import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react';

export interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

const CACHE_KEYS_TO_CLEAR = [
  'clade_explorer_absorbed_taxa_v2',
  'clade_explorer_thumbnails_v3',
] as const;

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  public override state: AppErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Clade Explorer render error:', error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleClearAndReload = (): void => {
    try {
      for (const key of CACHE_KEYS_TO_CLEAR) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const buttonBase = {
      minHeight: '44px',
      padding: '0 18px',
      borderRadius: '999px',
      fontWeight: 700,
      fontSize: '0.9rem',
      cursor: 'pointer',
    } as const;

    const fallback: ReactElement = (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          padding: '24px',
          textAlign: 'center',
          backgroundColor: '#0B1410',
          color: '#ECFDF5',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
          Something interrupted Clade Explorer
        </h1>
        <p style={{ margin: 0, maxWidth: '360px', fontSize: '0.9rem', color: '#A7F3D0' }}>
          Reload to continue, or clear the cached taxon snapshot if the issue persists.
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              ...buttonBase,
              border: 'none',
              backgroundColor: '#10B981',
              color: '#052E16',
            }}
          >
            Reload App
          </button>
          <button
            type="button"
            onClick={this.handleClearAndReload}
            style={{
              ...buttonBase,
              border: '1px solid #34D399',
              backgroundColor: 'transparent',
              color: '#ECFDF5',
            }}
          >
            Clear Local Cache &amp; Reload
          </button>
        </div>
      </div>
    );

    return fallback;
  }
}
