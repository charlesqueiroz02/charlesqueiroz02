import React from 'react';
import { Mic, Play, Sparkles, Square, X } from 'lucide-react';
import { WaveformVisualizer } from './WaveformVisualizer';
import { SAMPLE_MESSY_SPEECHES } from '../lib/samples';

interface DictationPanelProps {
  isRecording: boolean;
  isProcessing: boolean;
  recordingDuration: number;
  liveText: string;
  volume: number;
  onToggleRecording: () => void;
  onCancel: () => void;
  onSample: (text: string) => void;
}

const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Cartão principal do Estúdio: status, botão de ditar, ondas de áudio e falas de exemplo */
export const DictationPanel: React.FC<DictationPanelProps> = ({
  isRecording, isProcessing, recordingDuration, liveText, volume, onToggleRecording, onCancel, onSample,
}) => (
  <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-zinc-900/90 to-zinc-950 border border-zinc-800 p-6 sm:p-10 shadow-2xl flex flex-col items-center text-center">
    <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />

    <div role="status" aria-live="polite" className="mb-4 flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-950/80 border border-zinc-800 text-xs relative">
      <span className={`w-2 h-2 rounded-full ${isRecording ? 'bg-rose-500 animate-ping' : isProcessing ? 'bg-purple-400 animate-pulse' : 'bg-emerald-400'}`} />
      <span className="text-zinc-300 font-medium">
        {isRecording ? `Gravando • ${formatTime(recordingDuration)}` : isProcessing ? 'IA refinando o texto…' : 'Pronto para ditar'}
      </span>
    </div>

    <div className="w-full max-w-xl min-h-[48px] mb-4 flex items-center justify-center relative">
      {isRecording ? (
        <p className="text-sm sm:text-base text-purple-200 font-medium line-clamp-3">
          {liveText || 'Fale naturalmente… pausas, "né" e "tipo assim" serão removidos.'}
        </p>
      ) : isProcessing ? (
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
        onClick={onToggleRecording}
        disabled={isProcessing}
        aria-label={isRecording ? 'Finalizar gravação e refinar com IA' : isProcessing ? 'Aguarde, a IA está processando' : 'Começar a ditar'}
        className={`relative w-32 h-32 rounded-full flex flex-col items-center justify-center gap-1 shadow-2xl transition-all duration-300 active:scale-95 ${
          isRecording
            ? 'bg-gradient-to-tr from-rose-600 via-red-500 to-amber-500 text-white ring-8 ring-rose-500/20'
            : isProcessing
            ? 'bg-zinc-800 text-zinc-500'
            : 'bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-500 text-white ring-4 ring-purple-500/30'
        }`}
      >
        {isRecording ? <Square className="w-9 h-9 fill-current" /> : isProcessing ? <Sparkles className="w-9 h-9 animate-spin" /> : <Mic className="w-10 h-10" />}
        <span className="text-[11px] font-bold tracking-wider uppercase">{isRecording ? 'Finalizar' : isProcessing ? 'Aguarde' : 'Ditar'}</span>
      </button>
    </div>

    {isRecording && (
      <button onClick={onCancel} className="mt-3 text-xs text-zinc-400 flex items-center gap-1 relative">
        <X className="w-3.5 h-3.5" /> Cancelar
      </button>
    )}

    <div className="mt-4 w-full flex justify-center">
      <WaveformVisualizer isRecording={isRecording} volume={volume} />
    </div>

    {!isRecording && !isProcessing && (
      <div className="mt-5 pt-5 border-t border-zinc-800/80 w-full max-w-xl relative">
        <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-semibold mb-2.5 flex items-center justify-center gap-1.5">
          <Play className="w-3 h-3 text-purple-400" /> Teste com uma fala bagunçada
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {SAMPLE_MESSY_SPEECHES.map((s, i) => (
            <button
              key={i}
              onClick={() => onSample(s.raw)}
              className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-1.5"
            >
              <Sparkles className="w-3 h-3 text-purple-400" /> {s.label}
            </button>
          ))}
        </div>
      </div>
    )}
  </div>
);
