import { useCallback, useEffect, useState } from 'react';
import { DictationMode, DictationNote, DictionaryItem, ToneSettings, isDictationMode } from '../types';
import { MAX_HISTORY, parseBackup, sanitizeDictionary, sanitizeNotes, sanitizeSettings } from '../utils/backup';
import { newId } from '../utils/id';
import { setFeedbackPrefs } from '../utils/audio';
import { saveOrShareFile, syncNativeConfig } from '../lib/native';

const DEFAULT_SETTINGS: ToneSettings = {
  formality: 3,
  brevity: 3,
  language: 'pt-BR',
  autoCopy: false,
  hapticFeedback: true,
  soundEffects: true,
  apiKey: '',
  model: 'auto',
  customInstruction: '',
  keyboardContext: false,
};

/** setItem pode lançar (cota cheia, modo privado): nunca deixe isso quebrar a tela */
function saveLocal(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn('Falha ao salvar', key, e);
  }
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Dados do usuário guardados no aparelho: preferências, dicionário, histórico e o estilo
 * escolhido. Valida o que vem do localStorage e de backups, e mantém o teclado nativo e
 * os sons/vibração sincronizados com as preferências.
 */
export function useLocalData() {
  const [selectedMode, setSelectedMode] = useState<DictationMode>(() => {
    const saved = localStorage.getItem('dicta_mode');
    return isDictationMode(saved) ? saved : 'casual';
  });
  const [settings, setSettings] = useState<ToneSettings>(() => {
    // Dados salvos passam pela mesma validação do backup: localStorage corrompido não derruba o app
    const stored = loadJSON<Record<string, unknown>>('dicta_settings', {});
    return {
      ...DEFAULT_SETTINGS,
      ...sanitizeSettings(stored),
      apiKey: typeof stored?.apiKey === 'string' ? stored.apiKey.trim() : '',
    };
  });
  const [dictionary, setDictionary] = useState<DictionaryItem[]>(() =>
    sanitizeDictionary(
      loadJSON<unknown>('dicta_dictionary', [
        { id: '1', term: 'Komatsu' },
        { id: '2', term: 'PCP' },
        { id: '3', term: 'WhatsApp' },
      ])
    )
  );
  const [notesHistory, setNotesHistory] = useState<DictationNote[]>(() => sanitizeNotes(loadJSON<unknown>('dicta_history', [])));

  // ---------- Persistência local + sincronização com o teclado nativo ----------
  useEffect(() => saveLocal('dicta_settings', JSON.stringify(settings)), [settings]);
  useEffect(() => saveLocal('dicta_dictionary', JSON.stringify(dictionary)), [dictionary]);
  useEffect(() => saveLocal('dicta_history', JSON.stringify(notesHistory.slice(0, MAX_HISTORY))), [notesHistory]);
  useEffect(() => saveLocal('dicta_mode', selectedMode), [selectedMode]);

  useEffect(() => {
    syncNativeConfig({
      apiKey: settings.apiKey,
      model: settings.model,
      language: settings.language,
      formality: settings.formality,
      brevity: settings.brevity,
      customInstruction: settings.customInstruction,
      mode: selectedMode,
      dictionary: dictionary.map((d) => d.term),
      sounds: settings.soundEffects,
      haptics: settings.hapticFeedback,
      keyboardContext: settings.keyboardContext,
    });
  }, [settings, dictionary, selectedMode]);

  useEffect(() => {
    setFeedbackPrefs({ sounds: settings.soundEffects, haptics: settings.hapticFeedback });
  }, [settings.soundEffects, settings.hapticFeedback]);

  const updateSettings = useCallback((v: Partial<ToneSettings>) => setSettings((p) => ({ ...p, ...v })), []);

  // ---------- Dicionário ----------
  const addTerm = (term: string, category?: string) =>
    setDictionary((prev) =>
      prev.some((d) => d.term.toLowerCase() === term.toLowerCase())
        ? prev
        : [...prev, { id: newId(), term, category, createdAt: Date.now() }]
    );
  const removeTerm = (id: string) => setDictionary((prev) => prev.filter((i) => i.id !== id));

  // ---------- Backup ----------
  const exportBackup = () => {
    const { apiKey, keyboardContext, ...safeSettings } = settings;
    void apiKey; void keyboardContext;
    const data = { app: 'dicta-ai', version: 2, exportedAt: new Date().toISOString(), settings: safeSettings, dictionary, history: notesHistory };
    saveOrShareFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `dicta-backup-${new Date().toISOString().slice(0, 10)}.json`);
  };

  /** Devolve false se o arquivo não for um backup válido do Dicta */
  const importBackup = async (file: File): Promise<boolean> => {
    try {
      const data = parseBackup(await file.text());
      if (data.dictionary) setDictionary(data.dictionary);
      if (data.history) {
        const incoming = data.history;
        setNotesHistory((prev) => {
          const ids = new Set(prev.map((n) => n.id));
          return [...prev, ...incoming.filter((n) => !ids.has(n.id))]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, MAX_HISTORY);
        });
      }
      // A chave e o consentimento do teclado são deste aparelho: o backup não os altera
      setSettings((prev) => ({ ...prev, ...data.settings, apiKey: prev.apiKey, keyboardContext: prev.keyboardContext }));
      return true;
    } catch {
      return false;
    }
  };

  return {
    selectedMode, setSelectedMode,
    settings, updateSettings,
    dictionary, addTerm, removeTerm,
    notesHistory, setNotesHistory,
    exportBackup, importBackup,
  };
}
