import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react';
import {
  captureCrashReport,
  copyTextToClipboard,
  type CapturedCrashReport,
} from '../../services/crashDiagnostics.ts';
import { clearServiceWorkerRuntimeCaches } from '../../services/registerServiceWorker.ts';

export interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  report: CapturedCrashReport | null;
  copyStatus: 'idle' | 'copied' | 'failed';
}

const CACHE_KEYS_TO_CLEAR = [
  'clade_explorer_absorbed_taxa_v2',
  'clade_explorer_thumbnails_v3',
] as const;

function stripSheetParam(href: string): string {
  try {
    const url = new URL(href);
    url.searchParams.delete('sheet');
    return url.toString();
  } catch {
    return '/';
  }
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  public override state: AppErrorBoundaryState = {
    hasError: false,
    report: null,
    copyStatus: 'idle',
  };

  public static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    const report = captureCrashReport(error, { source: 'error-boundary' });
    return { hasError: true, report, copyStatus: 'idle' };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    const report = captureCrashReport(error, {
      source: 'error-boundary',
      componentStack: info.componentStack ?? null,
    });
    this.setState({ report });
    console.error('Clade Explorer render error:', error, info);
  }

  private handleCopyReport = (): void => {
    const encoded = this.state.report?.encoded ?? '';
    if (!encoded) return;
    void copyTextToClipboard(encoded).then((ok) => {
      this.setState({ copyStatus: ok ? 'copied' : 'failed' });
    });
  };

  private handleCloseSheetAndContinue = (): void => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const cleanUrl = stripSheetParam(window.location.href);
      window.history.replaceState(null, '', cleanUrl);
    }
    this.setState({ hasError: false, report: null, copyStatus: 'idle' });
  };

  private handleReload = (): void => {
    if (typeof window === 'undefined') return;
    const cleanUrl = stripSheetParam(window.location.href);
    window.location.replace(cleanUrl);
  };

  private handleClearAndReload = (): void => {
    try {
      for (const key of CACHE_KEYS_TO_CLEAR) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors (intentionally preserves LAST_CRASH_STORAGE_KEY)
    }
    if (typeof window === 'undefined') return;
    const cleanUrl = stripSheetParam(window.location.href);
    void Promise.race([
      clearServiceWorkerRuntimeCaches(),
      new Promise<void>((resolve) => window.setTimeout(resolve, 800)),
    ]).finally(() => {
      window.location.replace(cleanUrl);
    });
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const report = this.state.report;
    const summaryText = report
      ? `${report.payload.name}: ${report.payload.message}`
      : 'Unexpected rendering interruption';
    const encoded = report?.encoded ?? '';

    const buttonBase = {
      minHeight: '44px',
      padding: '0 16px',
      borderRadius: '999px',
      fontWeight: 700,
      fontSize: '0.86rem',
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
          gap: '12px',
          padding: '20px',
          textAlign: 'center',
          backgroundColor: '#0B1410',
          color: '#ECFDF5',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
          Something interrupted Clade Explorer
        </h1>
        <p
          style={{
            margin: 0,
            maxWidth: '420px',
            fontSize: '0.84rem',
            color: '#FCA5A5',
            wordBreak: 'break-word',
          }}
        >
          {summaryText}
        </p>

        {encoded && (
          <div
            style={{
              width: 'min(100%, 420px)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              alignItems: 'stretch',
            }}
          >
            <button
              type="button"
              data-testid="copy_crash_report_button"
              onClick={this.handleCopyReport}
              style={{
                ...buttonBase,
                border: 'none',
                backgroundColor: '#10B981',
                color: '#052E16',
              }}
            >
              {this.state.copyStatus === 'copied'
                ? '✓ Copied Crash Report'
                : this.state.copyStatus === 'failed'
                  ? 'Select & Copy Report Below'
                  : '📋 Copy Crash Report (Base64)'}
            </button>

            <textarea
              data-testid="crash_report_base64_output"
              aria-label="Base64 encoded crash report"
              readOnly
              rows={3}
              value={encoded}
              onFocus={(e) => e.currentTarget.select()}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                borderRadius: '10px',
                border: '1px solid #1E3A2F',
                backgroundColor: '#07100C',
                color: '#A7F3D0',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '0.7rem',
                padding: '8px',
                resize: 'none',
                wordBreak: 'break-all',
              }}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            data-testid="recover_close_sheet_button"
            onClick={this.handleCloseSheetAndContinue}
            style={{
              ...buttonBase,
              border: '1px solid #34D399',
              backgroundColor: '#064E3B',
              color: '#ECFDF5',
            }}
          >
            Close Sheet &amp; Continue
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              ...buttonBase,
              border: '1px solid #34D399',
              backgroundColor: 'transparent',
              color: '#ECFDF5',
            }}
          >
            Reload App
          </button>
          <button
            type="button"
            onClick={this.handleClearAndReload}
            style={{
              ...buttonBase,
              border: '1px solid #475569',
              backgroundColor: 'transparent',
              color: '#CBD5E1',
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
