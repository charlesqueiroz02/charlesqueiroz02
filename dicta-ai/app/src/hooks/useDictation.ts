import { Dispatch, MutableRefObject, SetStateAction, useEffect, useRef, useState } from 'react';
import { DictationMode, DictationNote, DictionaryItem, ToneSettings } from '../types';
import { AIContext, TranscribeResult, applyVoiceCommand, applyVoiceCommandAudio, refineText, transcribeAudio } from '../lib/gemini';
import { GeminiError } from '../lib/ai/client';
import { blobToBase64 } from '../lib/native';
import { toGeminiAudio } from '../utils/speech';
import { soundEffects } from '../utils/audio';
import { copyToClipboard } from '../utils/clipboard';
import { newId } from '../utils/id';
import { countWords } from '../utils/stats';
import type { ErrorBanner } from './useErrorBanner';

interface DictationParams {
  settings: ToneSettings;
  dictionary: DictionaryItem[];
  selectedMode: DictationMode;
  setSelectedMode: (mode: DictationMode) => void;
  setNotesHistory: Dispatch<SetStateAction<DictationNote[]>>;
  isRecording: boolean;
  /** Segundos gravados do ditado atual (vem de useRecorder) */
  durationRef: MutableRefObject<number>;
  errors: Pick<ErrorBanner, 'fail' | 'clearError' | 'setCanRetry'>;
  showToast: (msg: string) => void;
}

/**
 * Tudo que envolve a IA: o resultado na tela (texto bruto, refinado, vícios, idioma), as
 * ações (ditar, refinar, comandos, trocar estilo, importar áudio, tentar de novo) e o
 * histórico do texto atual.
 */
export function useDictation(params: DictationParams) {
  const { settings, dictionary, selectedMode, setSelectedMode, setNotesHistory, isRecording, durationRef, errors, showToast } = params;

  const [rawCapturedText, setRawCapturedText] = useState('');
  const [refinedText, setRefinedText] = useState('');
  const [fillerWordsRemoved, setFillerWordsRemoved] = useState<string[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState('Português (pt-BR)');
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  /** Entrada do histórico que o texto na tela representa (edições a atualizam) */
  const [currentNoteId, setCurrentNoteId] = useState<string | null>(null);
  /** Muda sempre que outra nota passa a ocupar a tela (ditado novo ou nota aberta do histórico) */
  const viewRef = useRef(0);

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

  // ---------- IA: roteiro único ----------
  // Toda ação de IA passa por runAi: uma de cada vez, o "processando" é ligado e desligado só
  // aqui e há um único caminho de erro. As tarefas apenas chamam a IA e entregam o resultado
  // a saveNewDictation (ditado novo) ou applyEdit (edição do texto atual).
  const busyRef = useRef(false);
  const runAi = async <T,>(task: () => Promise<T>, opts: { retryable: boolean }): Promise<T | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setIsProcessingAI(true);
    errors.clearError();
    try {
      return await task();
    } catch (err) {
      errors.fail(err, opts.retryable);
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

  const retry = async () => {
    const req = lastRequestRef.current;
    if (!req) return;
    await runAi(() => (req.kind === 'audio' ? dictateFromAudio(req) : dictateFromText(req.text)), { retryable: true });
  };

  /** Ditado novo: mostra, toca o som, copia (se ligado) e cria a entrada no histórico */
  const saveNewDictation = (r: { raw: string; refined: string; fillers: string[]; lang: string; mode: DictationMode }) => {
    setRawCapturedText(r.raw);
    setRefinedText(r.refined);
    setFillerWordsRemoved(r.fillers);
    setDetectedLanguage(r.lang);
    errors.setCanRetry(false);
    soundEffects.playSuccessSound();
    if (settings.autoCopy) copyToClipboard(r.refined).then((ok) => ok && showToast('Texto copiado ✓'));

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
    flushManualEdit();
    viewRef.current++;
    setCurrentNoteId(note.id);
    setNotesHistory((prev) => [note, ...prev]);
  };

  /** O histórico acompanha as edições do texto */
  const updateNote = (id: string | null, patch: { refinedText: string; mode?: DictationMode }) => {
    if (!id) return;
    setNotesHistory((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch, wordCount: countWords(patch.refinedText) } : n))
    );
  };

  /**
   * Edição feita pela IA (comando ou troca de estilo). Guarda a nota e a "vista" de quando o
   * pedido saiu: se a pessoa abriu outra nota enquanto a IA respondia, o resultado vai só para
   * o histórico da nota original e não sobrescreve o que está na tela.
   * Devolve false quando a resposta chegou para uma nota que já não está na tela.
   */
  const startEdit = () => {
    const noteId = currentNoteId;
    const view = viewRef.current;
    return (refined: string, mode?: DictationMode): boolean => {
      updateNote(noteId, mode ? { refinedText: refined, mode } : { refinedText: refined });
      if (viewRef.current !== view) {
        showToast(noteId ? 'A nota anterior foi atualizada no histórico' : 'Resposta descartada: o texto na tela mudou');
        return false;
      }
      setRefinedText(refined);
      soundEffects.playSuccessSound();
      return true;
    };
  };

  /** Edição manual: o histórico é salvo quando a pessoa para de digitar, não a cada tecla */
  const pendingEdit = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null);
  const flushManualEdit = () => {
    const p = pendingEdit.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingEdit.current = null;
    p.save();
  };
  const manualEdit = (text: string) => {
    setRefinedText(text);
    if (pendingEdit.current) clearTimeout(pendingEdit.current.timer);
    const noteId = currentNoteId;
    const save = () => updateNote(noteId, { refinedText: text });
    pendingEdit.current = { save, timer: setTimeout(() => { pendingEdit.current = null; save(); }, 600) };
  };
  // Ao sair da tela, não deixa salvamento pendente rodando depois
  useEffect(() => () => { if (pendingEdit.current) clearTimeout(pendingEdit.current.timer); }, []);

  // ---------- Ações de IA sobre o texto atual ----------
  const applyTextCommand = async (command: string) => {
    if (!refinedText.trim()) return;
    const applyEdit = startEdit();
    await runAi(async () => {
      const updated = await applyVoiceCommand(refinedText, command, aiCtx());
      if (!updated.trim()) {
        throw new GeminiError('A IA não devolveu um texto editado. Seu texto foi mantido — tente reformular o comando.', true);
      }
      applyEdit(updated);
    }, { retryable: false });
  };

  const applyAudioCommand = async (blob: Blob) => {
    if (!refinedText.trim()) return;
    const applyEdit = startEdit();
    await runAi(async () => {
      const { blob: audio, mime } = await toGeminiAudio(blob);
      const res = await applyVoiceCommandAudio(refinedText, await blobToBase64(audio), mime, aiCtx());
      if (!res.updatedText.trim()) {
        throw new GeminiError('Não entendi o comando falado. Seu texto foi mantido — tente de novo ou digite o comando.', true);
      }
      if (applyEdit(res.updatedText) && res.command) showToast(`✓ ${res.command}`);
    }, { retryable: false });
  };

  const switchMode = async (newMode: DictationMode) => {
    // Evita duas reescritas ao mesmo tempo (a resposta mais lenta sobrescreveria a outra)
    if (busyRef.current) return;
    const previousMode = selectedMode;
    setSelectedMode(newMode);
    const source = rawCapturedText || refinedText;
    if (!source || isRecording) return;
    const view = viewRef.current;
    const applyEdit = startEdit();
    const done = await runAi(async () => {
      const data = await refineText(source, aiCtx(newMode));
      if (data.refinedText.trim()) applyEdit(data.refinedText, newMode);
      return true;
    }, { retryable: false });
    // Se a IA falhou, o texto continua no estilo anterior: o chip volta junto
    // (a menos que outra nota já tenha sido aberta e escolhido o próprio estilo)
    if (!done && viewRef.current === view) setSelectedMode(previousMode);
  };

  // ---------- Ditado novo a partir de arquivo ou exemplo ----------
  const dictateUploadedAudio = async (dataUrl: string, mimeType: string, filename: string) => {
    durationRef.current = 0;
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    const mime = mimeType.split(';')[0] || 'audio/mpeg';
    const done = await runAi(async () => {
      await dictateFromAudio({ base64, mime, fallbackText: '' });
      return true;
    }, { retryable: true });
    if (done) showToast(`Arquivo "${filename}" processado`);
  };

  const dictateSample = (sampleText: string) => {
    durationRef.current = 0;
    runAi(() => dictateFromText(sampleText), { retryable: true });
  };

  /** Ditado gravado: transcreve o áudio ou, se for curto demais, usa a prévia ao vivo */
  const dictateFromRecording = async (blob: Blob | null, live: string) => {
    const audioBlob = blob && blob.size > 1500 && durationRef.current >= 1 ? blob : null;
    if (!audioBlob && !live) {
      errors.fail(new Error('Gravação muito curta. Segure um pouco mais e fale perto do microfone.'), false);
      return;
    }
    await runAi(async () => {
      if (!audioBlob) return dictateFromText(live);
      const { blob: audio, mime } = await toGeminiAudio(audioBlob);
      const base64 = await blobToBase64(audio);
      return dictateFromAudio({ base64, mime, fallbackText: live });
    }, { retryable: true });
  };

  /** Abre uma entrada do histórico como texto atual */
  const openNote = (note: DictationNote) => {
    flushManualEdit();
    viewRef.current++;
    setRefinedText(note.refinedText);
    setRawCapturedText(note.rawText);
    setFillerWordsRemoved(note.fillerWordsRemoved);
    setSelectedMode(note.mode);
    setCurrentNoteId(note.id);
  };

  /** Uma ação de IA está em andamento (ref: vale mesmo antes do próximo render) */
  const isBusy = () => busyRef.current;

  return {
    isProcessingAI, isBusy,
    rawCapturedText, refinedText, fillerWordsRemoved, detectedLanguage,
    dictateFromRecording, dictateUploadedAudio, dictateSample, retry,
    applyTextCommand, applyAudioCommand, switchMode, manualEdit, openNote,
  };
}
