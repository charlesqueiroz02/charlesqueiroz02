import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { StoreProvider } from './store';
import { applyTheme, readThemeMode } from './lib/theme';
import { initPwa } from './lib/pwa';

// Aplica o tema salvo antes de desenhar a tela (evita piscar claro → escuro)
applyTheme(readThemeMode());
// App instalável: service worker (só na versão publicada), botão Instalar e atualizações
initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
