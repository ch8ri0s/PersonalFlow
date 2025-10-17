import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router';
import App from './App';
import './styles/tailwind.css';
import '@xyflow/react/dist/style.css';
import { logger } from './utils/logger';
// You might need to uncomment this if you're using index.css for global styles
// import './index.css';

// Error boundary component
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null; errorInfo: React.ErrorInfo | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    logger.error('React Error Boundary caught an error:', { error, errorInfo });
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 border border-red-500 rounded bg-red-50 text-red-900">
          <h1 className="text-xl font-bold mb-2">Something went wrong.</h1>
          <p className="mb-4">
            The application encountered an error. Please try refreshing the
            page.
          </p>
          <details className="mb-4">
            <summary className="cursor-pointer">Error Details</summary>
            <p className="mt-2">{this.state.error && this.state.error.toString()}</p>
            <pre className="mt-2 p-2 bg-gray-100 overflow-auto text-sm">
              {this.state.errorInfo && this.state.errorInfo.componentStack}
            </pre>
          </details>
          <button 
            className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded" 
            onClick={() => window.location.reload()}
          >
            Refresh Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// Create the root and render the app
const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

// Remove StrictMode in development to prevent double execution of effects
// Keep it in production for better debugging
const AppWrapper = process.env.NODE_ENV === 'development' ? (
  <ErrorBoundary>
    <HashRouter>
      <App />
    </HashRouter>
  </ErrorBoundary>
) : (
  <React.StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <App />
      </HashRouter>
    </ErrorBoundary>
  </React.StrictMode>
);

root.render(AppWrapper);
