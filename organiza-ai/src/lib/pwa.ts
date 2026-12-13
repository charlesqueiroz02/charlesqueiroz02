import { useSyncExternalStore } from 'react';

/**
 * Instalação como app (PWA): registro do service worker, botão "Instalar",
 * aviso de nova versão e leitura dos arquivos recebidos pelo "Compartilhar".
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type State = { canInstall: boolean; installed: boolean; updateReady: boolean; isIos: boolean };

let deferred: BeforeInstallPromptEvent | null = null;
let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

// iPhone/iPad não têm o botão de instalar: é pelo Compartilhar → Adicionar à Tela de Início
const ios = () => typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

let state: State = { canInstall: false, installed: standalone(), updateReady: false, isIos: ios() };
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
};

export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // guardamos para mostrar nosso próprio botão
    deferred = e as BeforeInstallPromptEvent;
    set({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    set({ canInstall: false, installed: true });
  });

  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', async () => {
    try {
      // Na 1ª visita o service worker assume a página sem precisar recarregar;
      // só recarregamos quando uma versão NOVA substitui outra (botão "Atualizar agora")
      const hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('/sw.js');
      const track = (sw: ServiceWorker | null) => {
        if (!sw) return;
        const check = () => {
          // Só é "atualização" se já havia uma versão controlando a página
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = sw;
            set({ updateReady: true });
          }
        };
        check();
        sw.addEventListener('statechange', check);
      };
      track(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading || !hadController) return;
        reloading = true;
        window.location.reload();
      });
      // Procura versão nova ao voltar para o app
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    } catch (err) {
      console.warn('Service worker não registrado:', err);
    }
  });
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  set({ canInstall: false });
  return outcome === 'accepted';
}

export function applyUpdate() {
  waiting?.postMessage('SKIP_WAITING');
}

export function usePwa(): State {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb); },
    () => state,
    () => state,
  );
}

/** Arquivos que chegaram pelo "Compartilhar" do celular (lidos uma vez e apagados). */
export async function takeSharedFiles(): Promise<File[]> {
  if (!('caches' in window)) return [];
  const cache = await caches.open('organiza-compartilhados');
  const keys = await cache.keys();
  const files: File[] = [];
  for (const req of keys) {
    const res = await cache.match(req);
    if (res) {
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('X-File-Name') || 'arquivo');
      files.push(new File([blob], name, { type: blob.type || res.headers.get('Content-Type') || '' }));
    }
    await cache.delete(req);
  }
  return files;
}
