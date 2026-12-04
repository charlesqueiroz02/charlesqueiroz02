/**
 * Dicta AI 2.0 — Teclado e estúdio de ditado por voz com IA
 * Versão "local-first": roda 100% no aparelho + Gemini direto (sem servidor).
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic, Square, Sparkles, BookOpen, History, Settings, Smartphone, Layers, HelpCircle, Play,
  RotateCcw, AlertCircle, X, KeyRound, Clock, Type,
} from 'lucide-react';
import { DictationMode, DictationNote, DictionaryItem, ToneSettings, isDictationMode } from './types';
import { MAX_HISTORY, parseBackup, sanitizeDictionary, sanitizeNotes, sanitizeSettings } from './utils/backup';
import { VoiceRecordingManager, MicError, toGeminiAudio } from './utils/speech';
import { setFeedbackPrefs, soundEffects } from './utils/audio';
import { WaveformVisualizer } from './components/WaveformVisualizer';
import { DiffViewer } from './components/DiffViewer';
import { VoiceCommandBar } from './components/VoiceCommandBar';
import { KeyboardSimulator } from './components/KeyboardSimulator';
import { KeyboardSetupCard } from './components/KeyboardSetupCard';
import { DictionaryModal } from './components/DictionaryModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { SettingsModal } from './components/SettingsModal';
import { AudioUploader } from './components/AudioUploader';
import { MicPermissionModal } from './components/MicPermissionModal';
import { copyToClipboard } from './utils/clipboard';
import { MODES } from './lib/modes';
import { newId } from './utils/id';
import { countWords, timeSavedSeconds } from './utils/stats';
import { AIContext, TranscribeResult, transcribeAudio, refineText, applyVoiceCommand, applyVoiceCommandAudio } from './lib/gemini';
import { GeminiError } from './lib/ai/client';
import { blobToBase64, getAppVersion, isNativeApp, saveOrShareFile, syncNativeConfig } from './lib/native';

const SAMPLE_MESSY_SPEECHES = [
  {
    label: 'Reunião e Prazos',
    raw: 'Então, tipo assim, cara... a gente precisa entregar o relatório financeiro até amanhã às duas horas, não, peraí, acho melhor às três e meia da tarde, né? Porque o cliente tá cobrando, humm... e não pode esquecer de incluir os gráficos do Q3.',
  },
  {
    label: 'Alinhamento com Cliente',
    raw: 'Oi fulano, então ééé... falando sobre aquela proposta que você mandou, tipo, eu achei muito boa mas precisamos, sei lá, ajustar o valor do escopo em 10%, sabe? Vamos fechar até sexta-feira se você concordar com os termos.',
  },
  {
    label: 'Chão de Fábrica',
    raw: 'Pessoal, ééé, a lança da PC200 tá atrasada de novo porque faltou, tipo, a chapa do reforço, né? Aí a gente vai ter que, humm, reprogramar pra quinta, não, pra sexta de manhã, e avisar a montagem.',
  },
];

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
};

const MAX_RECORDING_SECONDS = 300;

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

export default function App() {
  const [activeTab, setActiveTab] = useState<'studio' | 'keyboard'>(() =>
    new URLSearchParams(location.search).get('tab') === 'keyboard' ? 'keyboard' : 'studio'
  );
  const [selectedMode, setSelectedMode] = useState<DictationMode>(() => {
    const saved = localStorage.getItem('dicta_mode');
    return isDictationMode(saved) ? saved : 'casual';
  });

  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [volume, setVolume] = useState(0);
  const [liveInterimText, setLiveInterimText] = useState('');
  const [rawCapturedText, setRawCapturedText] = useState('');
  const [refinedText, setRefinedText] = useState('');
  const [fillerWordsRemoved, setFillerWordsRemoved] = useState<string[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState('Português (pt-BR)');
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [isDictionaryOpen, setIsDictionaryOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMicHelpOpen, setIsMicHelpOpen] = useState(false);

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

  const recorderRef = useRef<VoiceRecordingManager | null>(null);
  const timerRef = useRef<any>(null);
  const durationRef = useRef(0);
  // Sempre aponta para a versão mais recente de handleStopRecording (o setInterval guardaria uma cópia antiga)
  const stopRecordingRef = useRef<() => void>(() => {});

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
    });
  }, [settings, dictionary, selectedMode]);

  useEffect(() => {
    setFeedbackPrefs({ sounds: settings.soundEffects, haptics: settings.hapticFeedback });
  }, [settings.soundEffects, settings.hapticFeedback]);

  // Primeira abertura sem chave → abre Preferências
  useEffect(() => {
    if (!settings.apiKey && !sessionStorage.getItem('dicta_key_prompted')) {
      sessionStorage.setItem('dicta_key_prompted', '1');
      setTimeout(() => setIsSettingsOpen(true), 600);
    }
    if (new URLSearchParams(location.search).get('action') === 'dictate') {
      setTimeout(() => handleStartRecording(), 500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showToast = (msg: string) => {
    // Cancela o timer anterior: senão um toast antigo apagaria o novo antes da hora
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  const aiCtx = (mode: DictationMode = selectedMode): AIContext => ({
    apiKey: settings.apiKey,
    model: settings.model,
    mode,
    formality: settings.formality,
    brevity: settings.brevity,
    language: settings.language,
    dictionary: dictionary.map((d) => d.term),
    customInstruction: settings.customInstruction,
  });

  const fail = (err: unknown, retryable: boolean) => {
    setErrorMessage(err instanceof Error && err.message ? err.message : 'Algo deu errado.');
    // Erro "fatal" (chave inválida, fala não entendida…) não melhora repetindo
    setCanRetry(retryable && !(err instanceof GeminiError && err.fatal));
  };

  // ---------- Botão voltar do Android ----------
  useEffect(() => {
    window.__dictaOnBack = () => {
      if (isSettingsOpen) return setIsSettingsOpen(false), true;
      if (isHistoryOpen) return setIsHistoryOpen(false), true;
      if (isDictionaryOpen) return setIsDictionaryOpen(false), true;
      if (isMicHelpOpen) return setIsMicHelpOpen(false), true;
      if (isRecording) return cancelRecording(), true;
      if (activeTab !== 'studio') return setActiveTab('studio'), true;
      return false;
    };
  });

  // ---------- Gravação ----------
  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const handleStartRecording = async () => {
    if (isProcessingAI) return;
    setErrorMessage(null);
    setMicDenied(false);
    setLiveInterimText('');
    setRecordingDuration(0);
    durationRef.current = 0;

    const manager = new VoiceRecordingManager();
    manager.setLanguage(settings.language);
    manager.onTranscriptChange = (final, interim) => setLiveInterimText((final + ' ' + interim).trim());
    manager.onVolumeChange = setVolume;

    try {
      await manager.start();
    } catch (err) {
      if (err instanceof MicError && err.code === 'denied') {
        setMicDenied(true);
        if (isNativeApp()) window.DictaNative!.requestMicPermission();
      }
      fail(err, false);
      return;
    }
    soundEffects.playStartSound();
    recorderRef.current = manager;
    setIsRecording(true);
    timerRef.current = setInterval(() => {
      durationRef.current += 1;
      setRecordingDuration(durationRef.current);
      if (durationRef.current >= MAX_RECORDING_SECONDS) stopRecordingRef.current();
    }, 1000);
  };

  const cancelRecording = () => {
    stopTimer();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsRecording(false);
    setVolume(0);
    setLiveInterimText('');
  };

  const handleStopRecording = async () => {
    const manager = recorderRef.current;
    if (!manager) return;
    recorderRef.current = null;
    stopTimer();
    soundEffects.playStopSound();
    setIsRecording(false);
    setVolume(0);

    const blob = await manager.stop();
    const live = manager.getLiveText() || liveInterimText.trim();
    const audioBlob = blob && blob.size > 1500 && durationRef.current >= 1 ? blob : null;
    if (!audioBlob && !live) {
      fail(new Error('Gravação muito curta. Segure um pouco mais e fale perto do microfone.'), false);
      return;
    }
    await runAi(async () => {
      if (!audioBlob) return dictateFromText(live);
      const { blob: audio, mime } = await toGeminiAudio(audioBlob);
      const base64 = await blobToBase64(audio);
      return dictateFromAudio({ base64, mime, fallbackText: live });
    }, { retryable: true });
  };

  stopRecordingRef.current = handleStopRecording;

  const handleToggleRecording = () => (isRecording ? handleStopRecording() : handleStartRecording());

  // ---------- IA: roteiro único ----------
  // Toda ação de IA passa por runAi: uma de cada vez, o "processando" é ligado e desligado só
  // aqui e há um único caminho de erro. As tarefas apenas chamam a IA e entregam o resultado
  // a saveNewDictation (ditado novo) ou applyEdit (edição do texto atual).
  const busyRef = useRef(false);
  const runAi = async <T,>(task: () => Promise<T>, opts: { retryable: boolean }): Promise<T | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setIsProcessingAI(true);
    setErrorMessage(null);
    try {
      return await task();
    } catch (err) {
      fail(err, opts.retryable);
      return null;
    } finally {
      busyRef.current = false;
      setIsProcessingAI(false);
    }
  };

  /** Último pedido de ditado, para o botão "Tentar novamente" */
  type DictationRequest =
    | { kind: 'audio'; base64: string; mime: string; fallbackText: string }
    | { kind: 'text'; text: string };
  const lastRequestRef = useRef<DictationRequest | null>(null);

  /** Ditado a partir de áudio; se a IA falhar e houver prévia ao vivo, refina o texto da prévia */
  const dictateFromAudio = async (req: { base64: string; mime: string; fallbackText: string }) => {
    lastRequestRef.current = { kind: 'audio', ...req };
    let data: TranscribeResult;
    try {
      data = await transcribeAudio(req.base64, req.mime, aiCtx());
    } catch (err) {
      if (req.fallbackText && !(err instanceof GeminiError && err.fatal)) return dictateFromText(req.fallbackText);
      throw err;
    }
    if (!data.refinedText.trim()) {
      throw new GeminiError('Não entendi nenhuma fala nesse áudio. Tente de novo em um lugar mais silencioso.', true);
    }
    saveNewDictation({
      raw: data.rawTranscript || req.fallbackText,
      refined: data.refinedText,
      fillers: data.fillerWordsRemoved,
      lang: data.detectedLanguage,
      mode: selectedMode,
    });
  };

  const dictateFromText = async (text: string, mode: DictationMode = selectedMode) => {
    lastRequestRef.current = { kind: 'text', text };
    const data = await refineText(text, aiCtx(mode));
    saveNewDictation({
      raw: text,
      refined: data.refinedText.trim() ? data.refinedText : text,
      fillers: data.fillerWordsRemoved,
      lang: data.detectedLanguage || 'auto',
      mode,
    });
  };

  const handleRetry = async () => {
    const req = lastRequestRef.current;
    if (!req) return;
    await runAi(() => (req.kind === 'audio' ? dictateFromAudio(req) : dictateFromText(req.text)), { retryable: true });
  };

  // ---------- Resultado: ditado novo ou edição do texto atual ----------
  /** Entrada do histórico que o texto na tela representa (edições a atualizam) */
  const [currentNoteId, setCurrentNoteId] = useState<string | null>(null);

  /** Ditado novo: mostra, toca o som, copia (se ligado) e cria a entrada no histórico */
  const saveNewDictation = (r: { raw: string; refined: string; fillers: string[]; lang: string; mode: DictationMode }) => {
    setRawCapturedText(r.raw);
    setRefinedText(r.refined);
    setFillerWordsRemoved(r.fillers);
    setDetectedLanguage(r.lang);
    setCanRetry(false);
    soundEffects.playSuccessSound();
    if (settings.autoCopy) copyToClipboard(r.refined).then(() => showToast('Texto copiado ✓'));

    const note: DictationNote = {
      id: newId(),
      timestamp: Date.now(),
      rawText: r.raw,
      refinedText: r.refined,
      mode: r.mode,
      detectedLanguage: r.lang,
      fillerWordsRemoved: r.fillers,
      durationSeconds: durationRef.current,
      wordCount: countWords(r.refined),
    };
    setCurrentNoteId(note.id);
    setNotesHistory((prev) => [note, ...prev]);
  };

  /** O histórico acompanha as edições do texto atual */
  const updateCurrentNote = (patch: { refinedText: string; mode?: DictationMode }) => {
    if (!currentNoteId) return;
    setNotesHistory((prev) =>
      prev.map((n) => (n.id === currentNoteId ? { ...n, ...patch, wordCount: countWords(patch.refinedText) } : n))
    );
  };

  /** Edição feita pela IA (comando ou troca de estilo) */
  const applyEdit = (refined: string, mode?: DictationMode) => {
    setRefinedText(refined);
    updateCurrentNote(mode ? { refinedText: refined, mode } : { refinedText: refined });
    soundEffects.playSuccessSound();
  };

  /** Edição manual: o histórico é salvo quando a pessoa para de digitar, não a cada tecla */
  const editSaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleManualEdit = (text: string) => {
    setRefinedText(text);
    clearTimeout(editSaveTimer.current);
    editSaveTimer.current = setTimeout(() => updateCurrentNote({ refinedText: text }), 600);
  };

  // ---------- Ações de IA sobre o texto atual ----------
  const handleApplyVoiceCommand = async (command: string) => {
    if (!refinedText.trim()) return;
    await runAi(async () => {
      const updated = await applyVoiceCommand(refinedText, command, aiCtx());
      if (!updated.trim()) {
        throw new GeminiError('A IA não devolveu um texto editado. Seu texto foi mantido — tente reformular o comando.', true);
      }
      applyEdit(updated);
    }, { retryable: false });
  };

  const handleApplyAudioCommand = async (blob: Blob) => {
    if (!refinedText.trim()) return;
    await runAi(async () => {
      const { blob: audio, mime } = await toGeminiAudio(blob);
      const res = await applyVoiceCommandAudio(refinedText, await blobToBase64(audio), mime, aiCtx());
      if (!res.updatedText.trim()) {
        throw new GeminiError('Não entendi o comando falado. Seu texto foi mantido — tente de novo ou digite o comando.', true);
      }
      applyEdit(res.updatedText);
      if (res.command) showToast(`✓ ${res.command}`);
    }, { retryable: false });
  };

  const handleSwitchMode = async (newMode: DictationMode) => {
    // Evita duas reescritas ao mesmo tempo (a resposta mais lenta sobrescreveria a outra)
    if (busyRef.current) return;
    setSelectedMode(newMode);
    const source = rawCapturedText || refinedText;
    if (!source || isRecording) return;
    await runAi(async () => {
      const data = await refineText(source, aiCtx(newMode));
      if (data.refinedText.trim()) applyEdit(data.refinedText, newMode);
    }, { retryable: false });
  };

  // ---------- Ditado novo a partir de arquivo ou exemplo ----------
  const handleAudioUploaded = async (dataUrl: string, mimeType: string, filename: string) => {
    durationRef.current = 0;
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    const mime = mimeType.split(';')[0] || 'audio/mpeg';
    const done = await runAi(async () => {
      await dictateFromAudio({ base64, mime, fallbackText: '' });
      return true;
    }, { retryable: true });
    if (done) showToast(`Arquivo "${filename}" processado`);
  };

  const handleTestSample = (sampleText: string) => {
    setLiveInterimText(sampleText);
    durationRef.current = 0;
    runAi(() => dictateFromText(sampleText), { retryable: true });
  };

  // ---------- Dicionário / histórico / backup ----------
  const handleAddDictionaryItem = (term: string, category?: string) =>
    setDictionary((prev) =>
      prev.some((d) => d.term.toLowerCase() === term.toLowerCase())
        ? prev
        : [...prev, { id: newId(), term, category, createdAt: Date.now() }]
    );
  const handleRemoveDictionaryItem = (id: string) => setDictionary((prev) => prev.filter((i) => i.id !== id));

  const handleExportBackup = () => {
    const { apiKey, ...safeSettings } = settings;
    void apiKey;
    const data = { app: 'dicta-ai', version: 2, exportedAt: new Date().toISOString(), settings: safeSettings, dictionary, history: notesHistory };
    saveOrShareFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `dicta-backup-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const handleImportBackup = async (file: File) => {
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
      setSettings((prev) => ({ ...prev, ...data.settings, apiKey: prev.apiKey }));
      showToast('Backup importado ✓');
    } catch {
      showToast('Arquivo de backup inválido');
    }
  };

  const totalWords = notesHistory.reduce((s, n) => s + (n.wordCount || 0), 0);
  const minutesSaved = Math.round(timeSavedSeconds(totalWords) / 60);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  // Versão real do app instalado (no navegador não há versão de loja para mostrar)
  const appVersion = getAppVersion();

  const onUpdateSettings = useCallback((v: Partial<ToneSettings>) => setSettings((p) => ({ ...p, ...v })), []);

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col selection:bg-purple-500/30 selection:text-white">
      <header className="sticky top-0 z-40 bg-[#090A0F]/90 backdrop-blur-xl border-b border-zinc-800/80 px-3 sm:px-8 py-2.5">
        <div className="flex items-center justify-between gap-2 max-w-5xl mx-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-pink-500 flex items-center justify-center shadow-lg shadow-purple-500/20 ring-1 ring-white/20 shrink-0">
              <Mic className="w-5 h-5 text-white" />
            </div>
            <div className="leading-tight">
              <h1 className="font-extrabold text-base tracking-tight text-white">Dicta</h1>
              <span className="text-[10px] uppercase tracking-wider text-purple-300/80 font-semibold">AI Keyboard</span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button onClick={() => setIsDictionaryOpen(true)} className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-purple-400" title="Dicionário" aria-label="Dicionário">
              <BookOpen className="w-4 h-4" />
            </button>
            <button onClick={() => setIsHistoryOpen(true)} className="relative p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-purple-400" title="Histórico" aria-label={`Histórico (${notesHistory.length} ditados)`}>
              <History className="w-4 h-4" />
              {notesHistory.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-purple-600 text-[9px] font-bold text-white flex items-center justify-center">
                  {notesHistory.length > 99 ? '99+' : notesHistory.length}
                </span>
              )}
            </button>
            <button onClick={() => setIsSettingsOpen(true)} className="relative p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300" title="Preferências" aria-label={settings.apiKey ? 'Preferências' : 'Preferências (chave da IA não configurada)'}>
              <Settings className="w-4 h-4" />
              {!settings.apiKey && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#090A0F]" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-8 space-y-5 pb-28">
        {!settings.apiKey && (
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="w-full p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3 text-left"
          >
            <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="flex-1">
              <div className="text-sm font-semibold text-amber-200">Configure a IA em 1 minuto</div>
              <div className="text-xs text-amber-200/70">Cole sua chave gratuita do Google Gemini para ativar o ditado.</div>
            </div>
            <span className="text-xs font-bold text-amber-300">Configurar ›</span>
          </button>
        )}

        {errorMessage && (
          <div role="alert" className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 text-rose-200 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <button onClick={() => setErrorMessage(null)} aria-label="Fechar aviso de erro" className="text-rose-400 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {canRetry && (
                <button onClick={handleRetry} className="px-3.5 py-2 bg-rose-600 text-white font-semibold rounded-xl flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" /> Tentar novamente
                </button>
              )}
              {micDenied && (
                <button
                  onClick={() => (isNativeApp() ? window.DictaNative!.openAppSettings() : setIsMicHelpOpen(true))}
                  className="px-3 py-2 bg-zinc-800 text-zinc-200 font-semibold rounded-xl border border-zinc-700 flex items-center gap-1.5"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-purple-400" /> Liberar microfone
                </button>
              )}
              {/chave/i.test(errorMessage) && (
                <button onClick={() => setIsSettingsOpen(true)} className="px-3 py-2 bg-zinc-800 text-zinc-200 font-semibold rounded-xl border border-zinc-700">
                  Abrir Preferências
                </button>
              )}
            </div>
          </div>
        )}

        <div role="tablist" aria-label="Seções" className="flex bg-zinc-900/90 p-1 rounded-2xl border border-zinc-800 text-sm">
          {[
            { id: 'studio' as const, label: 'Estúdio', icon: Sparkles },
            { id: 'keyboard' as const, label: 'Teclado', icon: Smartphone },
          ].map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 py-2 rounded-xl font-semibold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === t.id ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow' : 'text-zinc-400'
              }`}
            >
              <t.icon className="w-4 h-4" /> {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-400 flex items-center gap-1.5 px-1">
            <Layers className="w-3.5 h-3.5 text-purple-400" /> Estilo do texto
          </span>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar -mx-3.5 px-3.5">
            {MODES.map((m) => {
              const Icon = m.icon;
              const sel = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => handleSwitchMode(m.id)}
                  disabled={isProcessingAI}
                  aria-pressed={sel}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all border disabled:opacity-50 ${
                    sel
                      ? `bg-gradient-to-r ${m.color} text-white border-transparent shadow-lg shadow-purple-900/30`
                      : 'bg-zinc-900/80 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === 'studio' && (
          <div className="space-y-5">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-zinc-900/90 to-zinc-950 border border-zinc-800 p-6 sm:p-10 shadow-2xl flex flex-col items-center text-center">
              <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />

              <div role="status" aria-live="polite" className="mb-4 flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-950/80 border border-zinc-800 text-xs relative">
                <span className={`w-2 h-2 rounded-full ${isRecording ? 'bg-rose-500 animate-ping' : isProcessingAI ? 'bg-purple-400 animate-pulse' : 'bg-emerald-400'}`} />
                <span className="text-zinc-300 font-medium">
                  {isRecording ? `Gravando • ${formatTime(recordingDuration)}` : isProcessingAI ? 'IA refinando o texto…' : 'Pronto para ditar'}
                </span>
              </div>

              <div className="w-full max-w-xl min-h-[48px] mb-4 flex items-center justify-center relative">
                {isRecording ? (
                  <p className="text-sm sm:text-base text-purple-200 font-medium line-clamp-3">
                    {liveInterimText || 'Fale naturalmente… pausas, "né" e "tipo assim" serão removidos.'}
                  </p>
                ) : isProcessingAI ? (
                  <div className="flex items-center gap-2 text-purple-300 text-sm font-medium">
                    <Sparkles className="w-4 h-4 animate-spin" /> Removendo vícios e formatando…
                  </div>
                ) : (
                  <p className="text-sm text-zinc-400 max-w-md">Toque no botão, fale como quiser e toque de novo para finalizar.</p>
                )}
              </div>

              <div className="relative my-2">
                {isRecording && <div className="absolute -inset-4 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 opacity-60 blur-xl animate-pulse" />}
                <button
                  onClick={handleToggleRecording}
                  disabled={isProcessingAI}
                  aria-label={isRecording ? 'Finalizar gravação e refinar com IA' : isProcessingAI ? 'Aguarde, a IA está processando' : 'Começar a ditar'}
                  className={`relative w-32 h-32 rounded-full flex flex-col items-center justify-center gap-1 shadow-2xl transition-all duration-300 active:scale-95 ${
                    isRecording
                      ? 'bg-gradient-to-tr from-rose-600 via-red-500 to-amber-500 text-white ring-8 ring-rose-500/20'
                      : isProcessingAI
                      ? 'bg-zinc-800 text-zinc-500'
                      : 'bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-500 text-white ring-4 ring-purple-500/30'
                  }`}
                >
                  {isRecording ? <Square className="w-9 h-9 fill-current" /> : isProcessingAI ? <Sparkles className="w-9 h-9 animate-spin" /> : <Mic className="w-10 h-10" />}
                  <span className="text-[11px] font-bold tracking-wider uppercase">{isRecording ? 'Finalizar' : isProcessingAI ? 'Aguarde' : 'Ditar'}</span>
                </button>
              </div>

              {isRecording && (
                <button onClick={cancelRecording} className="mt-3 text-xs text-zinc-400 flex items-center gap-1 relative">
                  <X className="w-3.5 h-3.5" /> Cancelar
                </button>
              )}

              <div className="mt-4 w-full flex justify-center">
                <WaveformVisualizer isRecording={isRecording} volume={volume} />
              </div>

              {!isRecording && !isProcessingAI && (
                <div className="mt-5 pt-5 border-t border-zinc-800/80 w-full max-w-xl relative">
                  <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-semibold mb-2.5 flex items-center justify-center gap-1.5">
                    <Play className="w-3 h-3 text-purple-400" /> Teste com uma fala bagunçada
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SAMPLE_MESSY_SPEECHES.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => handleTestSample(s.raw)}
                        className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3 h-3 text-purple-400" /> {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {(refinedText || isProcessingAI) && (
              <div className="space-y-4">
                <DiffViewer
                  rawText={rawCapturedText || liveInterimText}
                  refinedText={refinedText}
                  fillerWordsRemoved={fillerWordsRemoved}
                  detectedLanguage={detectedLanguage}
                  mode={selectedMode}
                  onEditText={handleManualEdit}
                />
                <VoiceCommandBar
                  currentText={refinedText}
                  onApplyCommand={handleApplyVoiceCommand}
                  onApplyAudioCommand={handleApplyAudioCommand}
                  isLoading={isProcessingAI}
                />
              </div>
            )}

            {notesHistory.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {[
                  { icon: Type, v: totalWords.toLocaleString('pt-BR'), l: 'palavras ditadas' },
                  { icon: Clock, v: `${minutesSaved} min`, l: 'economizados' },
                  { icon: History, v: notesHistory.length, l: 'ditados' },
                ].map((s, i) => (
                  <div key={i} className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
                    <s.icon className="w-4 h-4 text-purple-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{s.v}</div>
                    <div className="text-[10px] text-zinc-500">{s.l}</div>
                  </div>
                ))}
              </div>
            )}

            <AudioUploader onAudioUploaded={handleAudioUploaded} onError={(msg) => fail(new Error(msg), false)} isLoading={isProcessingAI} />
          </div>
        )}

        {activeTab === 'keyboard' && (
          <div className="space-y-6">
            <KeyboardSetupCard hasApiKey={!!settings.apiKey} onOpenSettings={() => setIsSettingsOpen(true)} />

            <div className="text-center max-w-md mx-auto space-y-1">
              <h2 className="text-sm font-bold text-zinc-300">Prévia interativa</h2>
              <p className="text-xs text-zinc-500">Experimente aqui como o teclado se comporta.</p>
            </div>

            <KeyboardSimulator
              currentText={refinedText}
              liveText={liveInterimText}
              volume={volume}
              isRecording={isRecording}
              onToggleRecording={handleToggleRecording}
              onRefineMode={handleSwitchMode}
              activeMode={selectedMode}
              isLoading={isProcessingAI}
            />
          </div>
        )}
      </main>

      <footer className="py-6 border-t border-zinc-900 text-center text-[11px] text-zinc-500">
        Dicta AI{appVersion ? ` ${appVersion}` : ''} • seus dados ficam no seu aparelho
      </footer>

      {/* Região fixa: leitores de tela anunciam cada novo aviso */}
      <div role="status" aria-live="polite" className="sr-only">
        {toast}
      </div>
      {toast && (
        <div aria-hidden="true" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-zinc-800 border border-zinc-700 text-sm text-white shadow-2xl max-w-[90vw] truncate">
          {toast}
        </div>
      )}

      <DictionaryModal
        isOpen={isDictionaryOpen}
        onClose={() => setIsDictionaryOpen(false)}
        items={dictionary}
        onAddItem={handleAddDictionaryItem}
        onRemoveItem={handleRemoveDictionaryItem}
      />

      <HistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        notes={notesHistory}
        onSelectNote={(note) => {
          setRefinedText(note.refinedText);
          setRawCapturedText(note.rawText);
          setFillerWordsRemoved(note.fillerWordsRemoved);
          setSelectedMode(note.mode);
          setCurrentNoteId(note.id);
          setActiveTab('studio');
          setIsHistoryOpen(false);
        }}
        onDeleteNote={(id) => setNotesHistory((prev) => prev.filter((n) => n.id !== id))}
        onTogglePin={(id) => setNotesHistory((prev) => prev.map((n) => (n.id === id ? { ...n, isPinned: !n.isPinned } : n)))}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onClearHistory={() => setNotesHistory([])}
        historyCount={notesHistory.length}
      />

      <MicPermissionModal
        isOpen={isMicHelpOpen}
        onClose={() => setIsMicHelpOpen(false)}
        onTryDemo={() => {
          setErrorMessage(null);
          setIsMicHelpOpen(false);
          handleTestSample(SAMPLE_MESSY_SPEECHES[0].raw);
        }}
      />
    </div>
  );
}
