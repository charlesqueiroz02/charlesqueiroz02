import { useRef, useState } from 'react';
import { MicError, VoiceRecordingManager } from '../utils/speech';
import { soundEffects } from '../utils/audio';
import { isNativeApp } from '../lib/native';

export const MAX_RECORDING_SECONDS = 300;

interface RecorderOptions {
  language: string;
  /** Falha ao abrir o microfone; micDenied = o usuário negou a permissão */
  onStartError: (err: unknown, micDenied: boolean) => void;
  /** Chamado quando a gravação atinge o tempo máximo */
  onMaxDuration: () => void;
}

/** Ciclo de vida da gravação: microfone, cronômetro, volume e prévia ao vivo do texto */
export function useRecorder(opts: RecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [volume, setVolume] = useState(0);
  const [liveText, setLiveText] = useState('');

  const recorderRef = useRef<VoiceRecordingManager | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Segundos gravados (lido também ao salvar o ditado no histórico) */
  const durationRef = useRef(0);
  // Sempre aponta para a versão mais recente (o setInterval guardaria uma cópia antiga)
  const onMaxDurationRef = useRef(opts.onMaxDuration);
  onMaxDurationRef.current = opts.onMaxDuration;

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  /** Devolve false se o microfone não abriu (o erro vai para onStartError) */
  const start = async (): Promise<boolean> => {
    setLiveText('');
    setRecordingDuration(0);
    durationRef.current = 0;

    const manager = new VoiceRecordingManager();
    manager.setLanguage(opts.language);
    manager.onTranscriptChange = (final, interim) => setLiveText((final + ' ' + interim).trim());
    manager.onVolumeChange = setVolume;

    try {
      await manager.start();
    } catch (err) {
      const denied = err instanceof MicError && err.code === 'denied';
      if (denied && isNativeApp()) window.DictaNative!.requestMicPermission();
      opts.onStartError(err, denied);
      return false;
    }
    soundEffects.playStartSound();
    recorderRef.current = manager;
    setIsRecording(true);
    timerRef.current = setInterval(() => {
      durationRef.current += 1;
      setRecordingDuration(durationRef.current);
      if (durationRef.current >= MAX_RECORDING_SECONDS) onMaxDurationRef.current();
    }, 1000);
    return true;
  };

  const cancel = () => {
    stopTimer();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsRecording(false);
    setVolume(0);
    setLiveText('');
  };

  /** Para a gravação e devolve o áudio e o texto da prévia ao vivo (null se não gravava) */
  const stop = async (): Promise<{ blob: Blob | null; live: string } | null> => {
    const manager = recorderRef.current;
    if (!manager) return null;
    recorderRef.current = null;
    stopTimer();
    soundEffects.playStopSound();
    setIsRecording(false);
    setVolume(0);

    const blob = await manager.stop();
    return { blob, live: manager.getLiveText() || liveText.trim() };
  };

  return { isRecording, recordingDuration, volume, liveText, setLiveText, durationRef, start, stop, cancel };
}
