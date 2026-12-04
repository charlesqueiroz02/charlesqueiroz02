/**
 * Dicta AI — Teclado e estúdio de ditado por voz com IA.
 * Versão "local-first": roda no aparelho + Gemini direto (sem servidor).
 * Este componente só junta as peças: dados locais (useLocalData), gravação (useRecorder),
 * IA (useDictation), avisos e as telas.
 */
import { useEffect, useMemo, useState } from 'react';
import { Smartphone, Sparkles } from 'lucide-react';
import { useLocalData } from './hooks/useLocalData';
import { useRecorder } from './hooks/useRecorder';
import { useDictation } from './hooks/useDictation';
import { useErrorBanner } from './hooks/useErrorBanner';
import { useToast } from './hooks/useToast';
import { AppHeader } from './components/AppHeader';
import { ApiKeyBanner } from './components/ApiKeyBanner';
import { ErrorBanner } from './components/ErrorBanner';
import { StyleChips } from './components/StyleChips';
import { DictationPanel } from './components/DictationPanel';
import { UsageStats } from './components/UsageStats';
import { Toast } from './components/Toast';
import { DiffViewer } from './components/DiffViewer';
import { VoiceCommandBar } from './components/VoiceCommandBar';
import { KeyboardSimulator } from './components/KeyboardSimulator';
import { KeyboardSetupCard } from './components/KeyboardSetupCard';
import { DictionaryModal } from './components/DictionaryModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { SettingsModal } from './components/SettingsModal';
import { AudioUploader } from './components/AudioUploader';
import { MicPermissionModal } from './components/MicPermissionModal';
import { SAMPLE_MESSY_SPEECHES } from './lib/samples';
import { getAppVersion, isNativeApp } from './lib/native';

export default function App() {
  const [activeTab, setActiveTab] = useState<'studio' | 'keyboard'>(() =>
    new URLSearchParams(location.search).get('tab') === 'keyboard' ? 'keyboard' : 'studio'
  );
  const [isDictionaryOpen, setIsDictionaryOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMicHelpOpen, setIsMicHelpOpen] = useState(false);

  const data = useLocalData();
  const errors = useErrorBanner();
  const { toast, showToast } = useToast();
  const recorder = useRecorder({
    language: data.settings.language,
    onStartError: (err, denied) => {
      if (denied) errors.setMicDenied(true);
      errors.fail(err, false);
    },
    onMaxDuration: () => handleStopRecording(),
  });
  const dictation = useDictation({
    settings: data.settings,
    dictionary: data.dictionary,
    selectedMode: data.selectedMode,
    setSelectedMode: data.setSelectedMode,
    setNotesHistory: data.setNotesHistory,
    isRecording: recorder.isRecording,
    durationRef: recorder.durationRef,
    errors,
    showToast,
  });

  // ---------- Gravação: microfone (useRecorder) → IA (useDictation) ----------
  const handleStartRecording = async () => {
    if (dictation.isBusy()) return;
    errors.clearError();
    errors.setMicDenied(false);
    await recorder.start();
  };

  const handleStopRecording = async () => {
    const recording = await recorder.stop();
    if (recording) await dictation.dictateFromRecording(recording.blob, recording.live);
  };

  const handleToggleRecording = () => (recorder.isRecording ? handleStopRecording() : handleStartRecording());

  const handleSample = (text: string) => {
    recorder.setLiveText(text);
    dictation.dictateSample(text);
  };

  const handleImportBackup = async (file: File) => {
    showToast((await data.importBackup(file)) ? 'Backup importado ✓' : 'Arquivo de backup inválido');
  };

  // Primeira abertura sem chave → abre Preferências; atalho ?action=dictate começa a gravar
  useEffect(() => {
    if (!data.settings.apiKey && !sessionStorage.getItem('dicta_key_prompted')) {
      sessionStorage.setItem('dicta_key_prompted', '1');
      setTimeout(() => setIsSettingsOpen(true), 600);
    }
    if (new URLSearchParams(location.search).get('action') === 'dictate') {
      setTimeout(() => handleStartRecording(), 500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Botão voltar do Android ----------
  useEffect(() => {
    window.__dictaOnBack = () => {
      if (isSettingsOpen) return setIsSettingsOpen(false), true;
      if (isHistoryOpen) return setIsHistoryOpen(false), true;
      if (isDictionaryOpen) return setIsDictionaryOpen(false), true;
      if (isMicHelpOpen) return setIsMicHelpOpen(false), true;
      if (recorder.isRecording) return recorder.cancel(), true;
      if (activeTab !== 'studio') return setActiveTab('studio'), true;
      return false;
    };
  });

  // Versão real do app instalado (no navegador não há versão de loja para mostrar)
  const appVersion = useMemo(getAppVersion, []);

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col selection:bg-purple-500/30 selection:text-white">
      <AppHeader
        historyCount={data.notesHistory.length}
        hasApiKey={!!data.settings.apiKey}
        onOpenDictionary={() => setIsDictionaryOpen(true)}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-8 space-y-5 pb-28">
        {!data.settings.apiKey && <ApiKeyBanner onOpen={() => setIsSettingsOpen(true)} />}

        {errors.errorMessage && (
          <ErrorBanner
            message={errors.errorMessage}
            canRetry={errors.canRetry}
            micDenied={errors.micDenied}
            onRetry={dictation.retry}
            onDismiss={errors.clearError}
            onFixMic={() => (isNativeApp() ? window.DictaNative!.openAppSettings() : setIsMicHelpOpen(true))}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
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

        <StyleChips selectedMode={data.selectedMode} disabled={dictation.isProcessingAI} onSelect={dictation.switchMode} />

        {activeTab === 'studio' && (
          <div className="space-y-5">
            <DictationPanel
              isRecording={recorder.isRecording}
              isProcessing={dictation.isProcessingAI}
              recordingDuration={recorder.recordingDuration}
              liveText={recorder.liveText}
              volume={recorder.volume}
              onToggleRecording={handleToggleRecording}
              onCancel={recorder.cancel}
              onSample={handleSample}
            />

            {(dictation.refinedText || dictation.isProcessingAI) && (
              <div className="space-y-4">
                <DiffViewer
                  rawText={dictation.rawCapturedText || recorder.liveText}
                  refinedText={dictation.refinedText}
                  fillerWordsRemoved={dictation.fillerWordsRemoved}
                  detectedLanguage={dictation.detectedLanguage}
                  mode={data.selectedMode}
                  onEditText={dictation.manualEdit}
                />
                <VoiceCommandBar
                  currentText={dictation.refinedText}
                  onApplyCommand={dictation.applyTextCommand}
                  onApplyAudioCommand={dictation.applyAudioCommand}
                  isLoading={dictation.isProcessingAI}
                />
              </div>
            )}

            {data.notesHistory.length > 0 && <UsageStats notes={data.notesHistory} />}

            <AudioUploader onAudioUploaded={dictation.dictateUploadedAudio} onError={(msg) => errors.fail(new Error(msg), false)} isLoading={dictation.isProcessingAI} />
          </div>
        )}

        {activeTab === 'keyboard' && (
          <div className="space-y-6">
            <KeyboardSetupCard
              hasApiKey={!!data.settings.apiKey}
              onOpenSettings={() => setIsSettingsOpen(true)}
              contextConsent={data.settings.keyboardContext}
              onSetContextConsent={(accepted) => data.updateSettings({ keyboardContext: accepted })}
            />

            <div className="text-center max-w-md mx-auto space-y-1">
              <h2 className="text-sm font-bold text-zinc-300">Prévia interativa</h2>
              <p className="text-xs text-zinc-500">Experimente aqui como o teclado se comporta.</p>
            </div>

            <KeyboardSimulator
              currentText={dictation.refinedText}
              liveText={recorder.liveText}
              volume={recorder.volume}
              isRecording={recorder.isRecording}
              onToggleRecording={handleToggleRecording}
              onRefineMode={dictation.switchMode}
              activeMode={data.selectedMode}
              isLoading={dictation.isProcessingAI}
            />
          </div>
        )}
      </main>

      <footer className="py-6 border-t border-zinc-900 text-center text-[11px] text-zinc-500">
        Dicta AI{appVersion ? ` ${appVersion}` : ''} • seus dados ficam no seu aparelho
      </footer>

      <Toast message={toast} />

      <DictionaryModal
        isOpen={isDictionaryOpen}
        onClose={() => setIsDictionaryOpen(false)}
        items={data.dictionary}
        onAddItem={data.addTerm}
        onRemoveItem={data.removeTerm}
      />

      <HistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        notes={data.notesHistory}
        onSelectNote={(note) => {
          dictation.openNote(note);
          setActiveTab('studio');
          setIsHistoryOpen(false);
        }}
        onDeleteNote={(id) => data.setNotesHistory((prev) => prev.filter((n) => n.id !== id))}
        onTogglePin={(id) => data.setNotesHistory((prev) => prev.map((n) => (n.id === id ? { ...n, isPinned: !n.isPinned } : n)))}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={data.settings}
        onUpdateSettings={data.updateSettings}
        onExportBackup={data.exportBackup}
        onImportBackup={handleImportBackup}
        onClearHistory={() => data.setNotesHistory([])}
        historyCount={data.notesHistory.length}
      />

      <MicPermissionModal
        isOpen={isMicHelpOpen}
        onClose={() => setIsMicHelpOpen(false)}
        onTryDemo={() => {
          errors.clearError();
          setIsMicHelpOpen(false);
          handleSample(SAMPLE_MESSY_SPEECHES[0].raw);
        }}
      />
    </div>
  );
}
