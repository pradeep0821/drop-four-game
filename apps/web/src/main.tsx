import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { useAppStore } from './stores/appStore';
import './styles/app.css';

const updateSW = registerSW({
  onNeedRefresh() {
    useAppStore.getState().setPwaUpdate(true, () => updateSW(true));
  },
  onOfflineReady() {
    useAppStore.getState().showToast('Ready to play offline!');
  },
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
