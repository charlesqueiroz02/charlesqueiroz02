import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Tema: 'auto' segue o celular/computador; 'light' e 'dark' fixam a escolha.
 * Aplica <html data-theme="light|dark"> (as cores trocam em src/index.css)
 * e ajusta a cor da barra do navegador e do app instalado.
 */
export type ThemeMode = 'auto' | 'light' | 'dark';
export type Resolved = 'light' | 'dark';

const KEY = 'organiza-ai:tema';
const BAR = { light: '#f6f4ef', dark: '#111917' };
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function readThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export const resolveTheme = (mode: ThemeMode): Resolved => (mode === 'auto' ? (media()?.matches ? 'dark' : 'light') : mode);

export function applyTheme(mode: ThemeMode) {
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', BAR[resolved]));
}

/** Estado do botão de tema; reage à troca de modo do sistema quando em 'auto'. */
export function useThemeMode() {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);
  useEffect(() => {
    applyTheme(mode);
    try { localStorage.setItem(KEY, mode); } catch { /* armazenamento indisponível */ }
    const m = media();
    if (mode !== 'auto' || !m) return;
    const onChange = () => applyTheme('auto');
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, [mode]);
  const cycle = () => setMode(m => (m === 'auto' ? 'light' : m === 'light' ? 'dark' : 'auto'));
  return { mode, setMode, cycle };
}

/** Tema em uso agora (para os gráficos, que precisam das cores em hex). */
export function useResolvedTheme(): Resolved {
  return useSyncExternalStore(
    cb => {
      const obs = new MutationObserver(cb);
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      return () => obs.disconnect();
    },
    () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),
    () => 'light',
  );
}
