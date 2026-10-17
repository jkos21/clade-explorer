import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { registerExtendedTaxa } from './data/extendedTaxa.ts';
import { restorePersistedGraftedNodes } from './services/scientificApiClient.ts';
import './styles.css';

// Register Denisovans, Hominin relatives, Megalodon, Woolly Mammoth, Trilobite & restore persisted discoveries
registerExtendedTaxa();
restorePersistedGraftedNodes();

const rootEl = document.getElementById('app');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
