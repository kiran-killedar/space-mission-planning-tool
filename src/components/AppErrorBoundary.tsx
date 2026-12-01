import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logger } from '../utils/logger';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level React error boundary preventing uncaught runtime exceptions from
 * blanking the entire scientific visualization HUD.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering failure',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error('ui', 'Uncaught HUD/Engine exception', {
      error: error.message,
      componentStack: info.componentStack,
    });
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-label="Application Recovery">
        <div className="modal-card" style={{ width: 'min(520px, calc(100vw - 24px))' }}>
          <div className="mono" style={{ fontSize: '10px', color: '#f87171', marginBottom: '6px' }}>
            AETHER FAULT CONTAINMENT // RUNTIME EXCEPTION
          </div>
          <h2 className="display-font" style={{ margin: '0 0 8px', fontSize: '18px' }}>
            Visualization Session Interrupted
          </h2>
          <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {this.state.errorMessage}
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="hud-icon-btn active" onClick={this.handleReset}>
              Recover Session
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => window.location.reload()}
            >
              Reload Application
            </button>
          </div>
        </div>
      </div>
    );
  }
}
