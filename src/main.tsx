import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { AppErrorBoundary } from './components/common/AppErrorBoundary.tsx';
import { registerServiceWorker } from './services/registerServiceWorker.ts';
import './styles/mobileTheme.css';

const rootEl = document.getElementById('app');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>,
  );
}

registerServiceWorker();
