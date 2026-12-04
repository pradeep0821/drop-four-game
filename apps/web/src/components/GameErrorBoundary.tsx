import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router';

interface Props {
  gameId: string;
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  retryKey: number;
}

/**
 * Class ErrorBoundary keyed by `gameId` so navigating between games resets
 * error state automatically, while offering Retry and Return Home recovery.
 */
export class GameErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
    retryKey: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected game error.',
    };
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.gameId !== this.props.gameId && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '', retryKey: 0 });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[GameErrorBoundary:${this.props.gameId}]`, error, info);
  }

  handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryKey: prev.retryKey + 1,
    }));
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="card stack" role="alert">
          <h2 className="section-title">⚠️ Something went wrong</h2>
          <p className="muted" style={{ margin: 0 }}>
            {this.state.errorMessage}
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={this.handleRetry}>
              Retry Game
            </button>
            <Link to="/" className="btn">
              Return Home
            </Link>
          </div>
        </div>
      );
    }

    return <div key={`${this.props.gameId}-${this.state.retryKey}`}>{this.props.children}</div>;
  }
}
