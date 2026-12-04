import React from 'react';
import { AlertCircle, HelpCircle, RotateCcw, X } from 'lucide-react';

interface ErrorBannerProps {
  message: string;
  canRetry: boolean;
  micDenied: boolean;
  onRetry: () => void;
  onDismiss: () => void;
  /** Leva à liberação do microfone (configurações do Android ou ajuda no navegador) */
  onFixMic: () => void;
  onOpenSettings: () => void;
}

/** Aviso de erro do topo, com as ações que resolvem cada caso */
export const ErrorBanner: React.FC<ErrorBannerProps> = ({ message, canRetry, micDenied, onRetry, onDismiss, onFixMic, onOpenSettings }) => (
  <div role="alert" className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-xs space-y-3">
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-2 text-rose-200 font-medium">
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
        <span>{message}</span>
      </div>
      <button onClick={onDismiss} aria-label="Fechar aviso de erro" className="text-rose-400 p-1">
        <X className="w-4 h-4" />
      </button>
    </div>
    <div className="flex flex-wrap gap-2">
      {canRetry && (
        <button onClick={onRetry} className="px-3.5 py-2 bg-rose-600 text-white font-semibold rounded-xl flex items-center gap-1.5">
          <RotateCcw className="w-3.5 h-3.5" /> Tentar novamente
        </button>
      )}
      {micDenied && (
        <button
          onClick={onFixMic}
          className="px-3 py-2 bg-zinc-800 text-zinc-200 font-semibold rounded-xl border border-zinc-700 flex items-center gap-1.5"
        >
          <HelpCircle className="w-3.5 h-3.5 text-purple-400" /> Liberar microfone
        </button>
      )}
      {/chave/i.test(message) && (
        <button onClick={onOpenSettings} className="px-3 py-2 bg-zinc-800 text-zinc-200 font-semibold rounded-xl border border-zinc-700">
          Abrir Preferências
        </button>
      )}
    </div>
  </div>
);
