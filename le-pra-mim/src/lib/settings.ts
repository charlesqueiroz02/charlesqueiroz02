/** Preferências salvas só no aparelho. */
import { useCallback, useEffect, useState } from 'react';

export interface Settings {
  /** Escala da fonte: 1 = 20 px */
  fontScale: number;
  rate: number;
  voiceURI: string | null;
  theme: 'auto' | 'claro' | 'escuro' | 'contraste';
  /** Mais espaço entre letras, palavras e linhas (ajuda pessoas com dislexia) */
  readingSpacing: boolean;
  /** Não ler em voz alta CPF/CNPJ/cartão completos */
  hideDocNumbers: boolean;
  /** Lê o resumo assim que o documento termina de ser processado */
  autoRead: boolean;
  /** Guardar documentos no histórico deste aparelho */
  keepHistory: boolean;
  useAi: boolean;
  geminiKey: string;
}

export const DEFAULT_SETTINGS: Settings = {
  fontScale: 1,
  rate: 1,
  voiceURI: null,
  theme: 'auto',
  readingSpacing: false,
  hideDocNumbers: true,
  autoRead: true,
  keepHistory: true,
  useAi: false,
  geminiKey: '',
};

const KEY = 'lpm_settings_v1';

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);
  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  return [settings, update] as const;
}
