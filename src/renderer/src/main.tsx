// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles/globals.css';
import '@xyflow/react/dist/style.css';
import { ErrorBoundary } from './components/ErrorBoundary';
// You might need to uncomment this if you're using index.css for global styles
// import './index.css';

// Create the root and render the app
const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

// Remove StrictMode in development to prevent double execution of effects
// Keep it in production for better debugging
const AppWrapper =
  process.env.NODE_ENV === 'development' ? (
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
